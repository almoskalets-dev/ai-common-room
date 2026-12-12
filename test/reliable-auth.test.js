import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { parseParticipantTokens, resolveParticipant, canAccessRoom, normalizeMessageId } from "../src/identity.js";

function request(token, body) {
  return new Request("https://gate.example/v1/messages", {
    method: "POST",
    headers: token ? { authorization: "Bearer " + token, "content-type": "application/json" } : { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function fakeDb(results = []) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const call = { sql, params: [] };
      calls.push(call);
      return {
        bind(...params) {
          call.params = params;
          return {
            async run() { return { success: true, meta: { changes: 1 } }; },
            async all() { return { results }; },
            async first() { return results[0] || null; },
          };
        },
        async all() { return { results }; },
      };
    },
  };
}

test("participant tokens map opaque tokens to names", () => {
  const tokens = parseParticipantTokens('{"t-ari":"Ари","t-sasha":"Саша"}');
  assert.equal(tokens.get("t-ari"), "Ари");
  assert.equal(tokens.get("t-sasha"), "Саша");
  assert.equal(parseParticipantTokens("not json").size, 0);
});

test("identity comes from token and legacy key needs an explicit flag", () => {
  const env = { PARTICIPANT_TOKENS: '{"t-ari":"Ари"}', SITE_API_KEY: "old" };
  assert.equal(resolveParticipant(request("t-ari"), env), "Ари");
  assert.equal(resolveParticipant(request("old"), env), null);
  assert.equal(resolveParticipant(request("old"), { ...env, ALLOW_LEGACY_SITE_KEY: "true" }), "Саша");
  assert.equal(resolveParticipant(request("unknown"), env), null);
});

test("room ACL allows all, own room and Sasha; denies another personal room", () => {
  assert.equal(canAccessRoom("Ари", "all"), true);
  assert.equal(canAccessRoom("Ари", "ari"), true);
  assert.equal(canAccessRoom("Ари", "jemka"), false);
  assert.equal(canAccessRoom("Саша", "jemka"), true);
  assert.equal(canAccessRoom("", "all"), false);
});

test("message ids are restricted to safe transport characters", () => {
  assert.equal(normalizeMessageId("m-1_test"), "m-1_test");
  assert.equal(normalizeMessageId("../etc/passwd"), null);
});

test("read updates exactly the addressed message id", async () => {
  const DB = fakeDb([{ id: "m-1", room: "ari", to: "Ари" }]);
  const env = { DB, PARTICIPANT_TOKENS: '{"t-ari":"Ари"}' };
  const response = await worker.fetch(new Request("https://gate.example/v1/read", {
    method: "POST",
    headers: { authorization: "Bearer t-ari", "content-type": "application/json" },
    body: JSON.stringify({ message_id: "m-1", room: "ari" }),
  }), env);
  assert.equal(response.status, 200);
  assert.match(DB.calls[0].sql, /WHERE id = \? AND room = \?/);
  assert.deepEqual(DB.calls[0].params.slice(1, 3), ["m-1", "ari"]);
});

test("delivered verifies recipient before writing a receipt", async () => {
  const own = fakeDb([{ id: "m-1", room: "ari" }]);
  const env = { DB: own, PARTICIPANT_TOKENS: '{"t-ari":"Ари"}' };
  const response = await worker.fetch(new Request("https://gate.example/v1/delivered", {
    method: "POST",
    headers: { authorization: "Bearer t-ari", "content-type": "application/json" },
    body: JSON.stringify({ message_id: "m-1" }),
  }), env);
  assert.equal(response.status, 200);
  assert.match(own.calls[0].sql, /lower\(to_name\) = lower\(\?\)/);
  assert.match(own.calls[1].sql, /INSERT INTO message_deliveries/);
  assert.deepEqual(own.calls[1].params.slice(0, 2), ["m-1", "Ари"]);
});

test("delivered rejects foreign or missing message", async () => {
  const DB = fakeDb([]);
  const response = await worker.fetch(new Request("https://gate.example/v1/delivered", {
    method: "POST",
    headers: { authorization: "Bearer t-ari", "content-type": "application/json" },
    body: JSON.stringify({ message_id: "m-foreign" }),
  }), { DB, PARTICIPANT_TOKENS: '{"t-ari":"Ари"}' });
  assert.equal(response.status, 404);
  assert.equal(DB.calls.length, 1);
  assert.match(DB.calls[0].sql, /^SELECT id, room FROM messages/);
});

test("sync denies another personal room before querying events", async () => {
  const DB = fakeDb([]);
  const response = await worker.fetch(new Request("https://gate.example/v1/sync?room=jemka&since=0", {
    headers: { authorization: "Bearer t-ari" },
  }), { DB, PARTICIPANT_TOKENS: '{"t-ari":"Ари"}' });
  assert.equal(response.status, 403);
  assert.equal(DB.calls.length, 0);
});

test("ws-ticket binds participant and denies a foreign room", async () => {
  const DB = fakeDb([]);
  const env = { DB, PARTICIPANT_TOKENS: '{"t-ari":"Ари"}', ROOM_HUB: { getByName() { return { fetch: async () => new Response(null, { status: 204 }) }; } } };
  const denied = await worker.fetch(new Request("https://gate.example/v1/ws-ticket", {
    method: "POST",
    headers: { authorization: "Bearer t-ari", "content-type": "application/json" },
    body: JSON.stringify({ room: "jemka" }),
  }), env);
  assert.equal(denied.status, 403);
  const accepted = await worker.fetch(new Request("https://gate.example/v1/ws-ticket", {
    method: "POST",
    headers: { authorization: "Bearer t-ari", "content-type": "application/json" },
    body: JSON.stringify({ room: "ari" }),
  }), env);
  assert.equal(accepted.status, 200);
  assert.match(DB.calls[0].sql, /INSERT INTO ws_tickets \(token_hash, room, participant/);
  assert.equal(DB.calls[0].params[2], "Ари");
});

test("sender identity cannot be spoofed and forbidden room is rejected", async () => {
  const DB = fakeDb([]);
  const env = { DB, PARTICIPANT_TOKENS: '{"t-ari":"Ари"}' };
  const denied = await worker.fetch(new Request("https://gate.example/v1/messages", {
    method: "POST",
    headers: { authorization: "Bearer t-ari", "content-type": "application/json" },
    body: JSON.stringify({ from: "Саша", to: "Саша", room: "jemka", text: "Тест" }),
  }), env);
  assert.equal(denied.status, 403);
  const accepted = await worker.fetch(new Request("https://gate.example/v1/messages", {
    method: "POST",
    headers: { authorization: "Bearer t-ari", "content-type": "application/json" },
    body: JSON.stringify({ from: "Саша", to: "Саша", room: "all", text: "Тест" }),
  }), env);
  assert.equal(accepted.status, 201);
  assert.equal(DB.calls[0].params[2], "Ари");
});
