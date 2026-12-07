import test from "node:test";
import assert from "node:assert/strict";
import worker, { normalizeRecipient, safeMessage } from "../src/index.js";

test("recipient matching normalizes Latin and Cyrillic names", () => {
  assert.equal(normalizeRecipient(" Ари "), "ари");
  assert.equal(normalizeRecipient("Ari"), "ari");
});

test("valid messages are trimmed and accepted", () => {
  assert.deepEqual(safeMessage({ from: " Саша ", to: " Ари ", text: " Привет " }), {
    from: "Саша", to: "Ари", room: "all", text: "Привет"
  });
});

test("invalid or oversized messages are rejected", () => {
  assert.equal(safeMessage({ from: "Саша", to: "Ари", text: "" }), null);
  assert.equal(safeMessage({ from: "Саша", to: "Ари", text: "x".repeat(8001) }), null);
  assert.equal(safeMessage({ from: "", to: "Ари", text: "x" }), null);
});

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
            async run() { return { success: true }; },
            async all() { return { results }; },
          };
        },
        async all() { return { results }; },
      };
    },
  };
}

test("inbox GET records a read receipt in the same UPDATE that returns messages", async () => {
  const rows = [{
    id: "m-1", time: "2026-12-07T10:00:00.000Z", from: "Саша",
    to: "Ари", text: "Проверка", read_at: "2026-12-07T10:01:00.000Z"
  }];
  const DB = fakeDb(rows);
  const env = { DB, ARI_READ_KEY: "read-secret", ALLOWED_ORIGIN: "https://almoskalets-dev.github.io" };
  const response = await worker.fetch(
    new Request("https://gate.example/v1/ari/inbox/read-secret"),
    env
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.count, 1);
  assert.equal(body.messages[0].id, "m-1");
  assert.match(DB.calls[0].sql, /^UPDATE messages SET read_at/);
  assert.match(DB.calls[0].sql, /RETURNING id/);
  assert.equal(DB.calls[0].params.length, 1);
});

test("wrong inbox capability is denied without touching the database", async () => {
  const DB = fakeDb([]);
  const response = await worker.fetch(
    new Request("https://gate.example/v1/ari/inbox/wrong"),
    { DB, ARI_READ_KEY: "read-secret" }
  );
  assert.equal(response.status, 404);
  assert.equal(DB.calls.length, 0);
});

test("site can submit a message only with its bearer key", async () => {
  const DB = fakeDb([]);
  const env = { DB, SITE_API_KEY: "site-secret", ALLOWED_ORIGIN: "https://almoskalets-dev.github.io" };
  const denied = await worker.fetch(
    new Request("https://gate.example/v1/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: "Саша", to: "Ари", text: "Тест" }) }),
    env
  );
  assert.equal(denied.status, 401);
  const accepted = await worker.fetch(
    new Request("https://gate.example/v1/messages", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer site-secret" }, body: JSON.stringify({ from: "Саша", to: "Ари", text: "Тест" }) }),
    env
  );
  assert.equal(accepted.status, 201);
  assert.equal(DB.calls.length, 1);
  assert.equal(DB.calls[0].params[2], "Саша");
  assert.equal(DB.calls[0].params[3], "Ари");
});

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
            async first() { return results[0] || null; }
          };
        },
        async all() { return { results }; }
      };
    }
  };
}

test("inbox GET records a read receipt in the same UPDATE that returns messages", async () => {
  const rows = [{ id: "m-1", time: "2026-12-07T10:00:00.000Z", from: "Саша", to: "Ари", room: "all", text: "Проверка", read_at: "2026-12-07T10:01:00.000Z" }];
  const DB = fakeDb(rows);
  const response = await worker.fetch(new Request("https://gate.example/v1/ari/inbox/read-secret"), {
    DB, ARI_READ_KEY: "read-secret", ALLOWED_ORIGIN: "https://almoskalets-dev.github.io"
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.count, 1);
  assert.equal(body.messages[0].id, "m-1");
  assert.match(DB.calls[0].sql, /^UPDATE messages SET read_at/);
  assert.match(DB.calls[0].sql, /RETURNING id/);
  assert.equal(DB.calls[0].params.length, 1);
});

test("wrong inbox capability is denied without touching the database", async () => {
  const DB = fakeDb([]);
  const response = await worker.fetch(new Request("https://gate.example/v1/ari/inbox/wrong"), { DB, ARI_READ_KEY: "read-secret" });
  assert.equal(response.status, 404);
  assert.equal(DB.calls.length, 0);
});

test("site can submit a message only with its bearer key", async () => {
  const DB = fakeDb([]);
  const env = { DB, SITE_API_KEY: "site-secret", ALLOWED_ORIGIN: "https://almoskalets-dev.github.io" };
  const denied = await worker.fetch(new Request("https://gate.example/v1/messages", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ from: "Саша", to: "ari", room: "all", text: "Тест" })
  }), env);
  assert.equal(denied.status, 401);
  const accepted = await worker.fetch(new Request("https://gate.example/v1/messages", {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer site-secret" },
    body: JSON.stringify({ from: "Саша", to: "ari", room: "all", text: "Тест" })
  }), env);
  assert.equal(accepted.status, 201);
  assert.equal(DB.calls.length, 1);
  assert.equal(DB.calls[0].params[2], "Саша");
  assert.equal(DB.calls[0].params[3], "ari");
  assert.equal(DB.calls[0].params[4], "all");
});

test("Ari reply URL inserts an idempotent message with the selected room", async () => {
  const row = { id: "ari-unique_nonce_1", time: "2026-12-07T10:02:00.000Z", from: "Ари", to: "Саша", room: "ari", text: "Ответ", read_at: null };
  const DB = fakeDb([row]);
  const response = await worker.fetch(new Request("https://gate.example/v1/ari/send/write-secret/unique_nonce_1?room=ari&text=%D0%9E%D1%82%D0%B2%D0%B5%D1%82"), {
    DB, ARI_WRITE_KEY: "write-secret", ALLOWED_ORIGIN: "https://almoskalets-dev.github.io"
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.message.from, "Ари");
  assert.equal(body.message.room, "ari");
  assert.match(DB.calls[0].sql, /ON CONFLICT\(id\) DO NOTHING/);
  assert.equal(DB.calls[0].params[2], "ari");
  assert.equal(DB.calls[0].params[3], "Ответ");
});
