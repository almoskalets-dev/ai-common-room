import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../realtime-client.js", import.meta.url), "utf8");
const page = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("recovery is tracked independently per room", () => {
  assert.match(source, /const recovering = new Map\(\)/);
  assert.match(source, /if \(recovering\.has\(room\)\) return recovering\.get\(room\)/);
  assert.match(source, /recovering\.delete\(room\)/);
});

test("WebSocket event sequence is not committed before sync recovery", () => {
  const start = source.indexOf("  function handleEvent(event, room)");
  const end = source.indexOf("  function closeSocket()", start);
  assert.notEqual(start, -1);
  const handler = source.slice(start, end);
  assert.doesNotMatch(handler, /setCursor\(/);
  assert.match(handler, /recover\(room\)/);
});

test("delivery receipt is persisted only after server acknowledgement", () => {
  const start = source.indexOf("  async function markDelivered(message)");
  const end = source.indexOf("  async function markRead", start);
  const method = source.slice(start, end);
  assert.match(method, /if \(!response\.ok\) return false/);
  assert.match(method, /rememberDelivered\(id\)/);
  assert.ok(method.indexOf("if (!response.ok) return false") < method.indexOf("rememberDelivered(id)"));
});

test("read receipt is marked locally only after server acknowledgement", () => {
  assert.match(source, /acrReadPending/);
  assert.match(source, /markRead\(id, message\.room \|\| room\)\.then\(\(ok\) => \{/);
  assert.match(source, /if \(ok\) element\.dataset\.acrRead = "1"/);
  assert.match(source, /delete element\.dataset\.acrReadPending/);
});

test("read receipts are tied to a visible message id", () => {
  const start = source.indexOf("  function markVisibleReads(room)");
  const end = source.indexOf("  function recoveryAvailable()", start);
  const method = source.slice(start, end);
  assert.match(method, /messageVisible\(element\)/);
  assert.match(method, /markRead\(id, message\.room \|\| room\)/);
  assert.doesNotMatch(method, /markRead\(room\)/);
});

test("feed rows use the renderer's stable message id instead of sender/text matching", () => {
  const start = source.indexOf("  function decorateFeed()");
  const end = source.indexOf("  function messageVisible", start);
  const method = source.slice(start, end);
  assert.match(method, /\.msg\[data-mid\]:not\(\[data-acr-id\]\)/);
  assert.match(method, /element\.dataset\.acrId = id/);
  assert.doesNotMatch(method, /querySelector\("\.meta"\)/);
});


test("gateway UI sync uses the participant-scoped sync endpoint and room cursor", () => {
  assert.match(page, /\/v1\/sync\?room=/);
  assert.match(page, /acr_sync_cursor_v2:/);
  assert.doesNotMatch(page, /\/v1\/status/);
});

test("legacy bulk read receipt is removed from the UI sync path", () => {
  assert.doesNotMatch(page, /markRoomRead/);
  assert.doesNotMatch(page, /JSON\.stringify\(\{\s*reader:\s*"sasha",\s*room\s*\}\)/);
});

 
test("background six-second catalog polling is removed", () => {
  assert.doesNotMatch(page, /setInterval\(\(\) => \{\s*if \(!document\.hidden\) syncCatalog\(true, false\);\s*\},\s*6000\)/);
});

test("recovery drains full sync pages before finishing", () => {
  const start = source.indexOf("  async function recover(room)");
  const end = source.indexOf("  function handleEvent", start);
  const method = source.slice(start, end);
  assert.match(method, /while \(!stopped\)/);
  assert.match(method, /events\.length < 80/);
  assert.match(method, /setCursor\(room, next\)/);
  assert.ok(method.indexOf("waitForDisplay(ids)") < method.indexOf("setCursor(room, next)"));
  assert.match(method, /if \(next === since\) return events\.length < 80/);
});
