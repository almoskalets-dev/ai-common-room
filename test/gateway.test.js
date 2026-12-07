import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRecipient, safeMessage } from "../src/index.js";

test("recipient matching normalizes Latin and Cyrillic names", () => {
  assert.equal(normalizeRecipient(" Ари "), "ари");
  assert.equal(normalizeRecipient("Ari"), "ari");
});

test("valid messages are trimmed and accepted", () => {
  assert.deepEqual(safeMessage({ from: " Саша ", to: " Ари ", text: " Привет " }), {
    from: "Саша", to: "Ари", text: "Привет"
  });
});

test("invalid or oversized messages are rejected", () => {
  assert.equal(safeMessage({ from: "Саша", to: "Ари", text: "" }), null);
  assert.equal(safeMessage({ from: "Саша", to: "Ари", text: "x".repeat(8001) }), null);
  assert.equal(safeMessage({ from: "", to: "Ари", text: "x" }), null);
});
