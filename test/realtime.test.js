import test from "node:test";
import assert from "node:assert/strict";
import worker, { RoomHub, parseSince, protocolFromRequest } from "../src/index.js";

function responseJson(response) { return response.json(); }

function fakeDb({ first = null, all = [], run = { success: true, meta: { changes: 1 } } } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const call = { sql, params: [] };
      calls.push(call);
      const statement = {
        bind(...params) {
          call.params = params;
          return {
            async run() { return typeof run === "function" ? run(call) : run; },
            async all() { return typeof all === "function" ? all(call) : { results: all }; },
            async first() { return typeof first === "function" ? first(call) : first; },
          };
        },
        async all() { return typeof all === "function" ? all(call) : { results: all }; },
        async first() { return typeof first === "function" ? first(call) : first; },
      };
      return statement;
    },
  };
}

const baseEnv = (DB, extra = {}) => ({
  DB,
  SASHA_API_KEY: "sasha-secret",
  ALLOWED_ORIGIN: "https://almoskalets-dev.github.io",
  ...extra,
});

function authorizedHeaders(extra = {}) {
  return { authorization: "Bearer sasha-secret", "content-type": "application/json", ...extra };
}

test("parseSince accepts only non-negative safe integer cursors", () => {
  assert.equal(parseSince(null), 0);
  assert.equal(parseSince("0"), 0);
  assert.equal(parseSince("123"), 123);
  assert.equal(parseSince("-1"), null);
  assert.equal(parseSince("1.2"), null);
  assert.equal(parseSince("abc"), null);
});

test("ticket protocol is extracted without accepting arbitrary subprotocols", () => {
  const request = new Request("https://gate.example/v1/ws", {
    headers: { "sec-websocket-protocol": "chat, ticket.abc123" },
  });
  assert.equal(protocolFromRequest(request), "ticket.abc123");
  assert.equal(protocolFromRequest(new Request("https://gate.example", { headers: { "sec-websocket-protocol": "chat" } })), null);
});

test("ticket endpoint requires bearer authorization and stores only a hash", async () => {
  const DB = fakeDb();
  const env = baseEnv(DB, { ROOM_HUB: { getByName() { return {}; } } });
  const denied = await worker.fetch(new Request("https://gate.example/v1/ws-ticket", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ room: "all" }),
  }), env);
  assert.equal(denied.status, 401);

  const accepted = await worker.fetch(new Request("https://gate.example/v1/ws-ticket", {
    method: "POST", headers: authorizedHeaders(), body: JSON.stringify({ room: "ari" }),
  }), env);
  const body = await responseJson(accepted);
  assert.equal(accepted.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.room, "ari");
  assert.equal(body.participant, "Саша");
  assert.equal(body.ticket.length, 64);
  assert.match(DB.calls[0].sql, /INSERT INTO ws_tickets/);
  assert.equal(DB.calls[0].params[1], "ari");
  assert.equal(DB.calls[0].params[2], "Саша");
  assert.notEqual(DB.calls[0].params[0], body.ticket);
});

test("sync validates auth and cursor, then returns event page and matching gateway messages", async () => {
  const eventRows = [{ seq: 9, message_id: "m9", room: "all", kind: "message.created", created_at: "2026-12-10T10:00:00.000Z", read_at: null }];
  const messageRows = [{ id: "m9", time: "2026-12-10T10:00:00.000Z", from: "Саша", to: "Ари", room: "all", text: "Тест", read_at: null }];
  let allCall = 0;
  const DB = fakeDb({ all: () => ({ results: allCall++ === 0 ? eventRows : messageRows }) });
  const env = baseEnv(DB);
  const denied = await worker.fetch(new Request("https://gate.example/v1/sync?since=0"), env);
  assert.equal(denied.status, 401);
  const invalid = await worker.fetch(new Request("https://gate.example/v1/sync?since=no", { headers: authorizedHeaders() }), env);
  assert.equal(invalid.status, 400);
  const response = await worker.fetch(new Request("https://gate.example/v1/sync?since=8", { headers: authorizedHeaders() }), env);
  const body = await responseJson(response);
  assert.equal(response.status, 200);
  assert.equal(body.cursor, 9);
  assert.equal(body.participant, "Саша");
  assert.equal(body.room, "all");
  assert.equal(body.events[0].kind, "message.created");
  assert.equal(body.messages[0].from, "Саша");
  assert.equal(body.messages[0].id, "m9");
});

test("websocket ticket is consumed atomically before forwarding to the room hub", async () => {
  let consumed = false;
  let forwarded = null;
  const DB = fakeDb({ first: () => {
    if (consumed) return null;
    consumed = true;
    return { room: "ari", participant: "Ари", expires_at: "2026-12-10T10:01:00.000Z" };
  } });
  const ROOM_HUB = { getByName(room) { assert.equal(room, "ari"); return { async fetch(request) { forwarded = request; return new Response("upgraded", { status: 200 }); } }; } };
  const env = baseEnv(DB, { ROOM_HUB });
  const request = () => new Request("https://gate.example/v1/ws", {
    headers: { upgrade: "websocket", origin: "https://almoskalets-dev.github.io", "sec-websocket-protocol": "ticket.abc" },
  });
  const first = await worker.fetch(request(), env);
  assert.equal(first.status, 200);
  assert.equal(forwarded.headers.get("sec-websocket-protocol"), "ticket.abc");
  assert.equal(new URL(forwarded.url).pathname, "/v1/ws");
  const second = await worker.fetch(request(), env);
  assert.equal(second.status, 401);
});

test("RoomHub drains the room event log in sequence and broadcasts the gateway event shapes", async () => {
  const sent = [];
  const sockets = [
    { readyState: 1, send: (data) => sent.push(JSON.parse(data)) },
    { readyState: 1, send: (data) => sent.push(JSON.parse(data)) },
  ];
  const storage = new Map();
  const events = [
    { seq: 11, message_id: "m11", room: "ari", kind: "message.created", created_at: "2026-12-10T10:00:00.000Z", read_at: null },
    { seq: 14, message_id: "m11", room: "ari", kind: "message.read", created_at: "2026-12-10T10:01:00.000Z", read_at: "2026-12-10T10:01:00.000Z" },
  ];
  const DB = {
    prepare(sql) {
      return { bind(...params) {
        return {
          async first() {
            if (sql.includes("MAX(seq)")) return { seq: 10 };
            if (sql.includes("FROM messages WHERE id")) return { id: "m11", time: "2026-12-10T10:00:00.000Z", from: "Саша", to: "Ари", room: "ari", text: "Привет", read_at: null };
            return null;
          },
          async all() {
            if (sql.includes("FROM message_events")) return { results: events.filter((event) => event.room === params[0] && event.seq > params[1]).slice(0, params[2]) };
            return { results: [] };
          },
        };
      } };
    },
  };
  const ctx = {
    storage: {
      async get(key) { return storage.get(key); },
      async put(key, value) { storage.set(key, value); },
    },
    getWebSockets: () => sockets,
  };
  const hub = new RoomHub(ctx, { DB });
  const initialized = await hub.fetch(new Request("https://hub.internal/initialize", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ room: "ari" }),
  }));
  assert.equal(initialized.status, 204);
  const response = await hub.fetch(new Request("https://hub.internal/notify", { method: "POST" }));
  assert.equal(response.status, 204);
  assert.deepEqual(sent.map((event) => event.type), ["message.created", "message.created", "message.read", "message.read"]);
  assert.deepEqual(sent.map((event) => event.seq), [11, 11, 14, 14]);
  assert.equal(sent[0].message.id, "m11");
  assert.equal(sent[2].message_id, "m11");
  assert.equal(await ctx.storage.get("last_seq"), 14);
});
