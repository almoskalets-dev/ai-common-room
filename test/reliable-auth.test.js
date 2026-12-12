import test from "node:test";
import assert from "node:assert/strict";
import { parseParticipantTokens, resolveParticipant, normalizeMessageId } from "../src/identity.js";

function request(token) {
  return new Request("https://gate.example/v1/messages", {
    method: "POST",
    headers: token ? { authorization: "Bearer " + token } : {},
  });
}

test("participant tokens map opaque tokens to names", () => {
  const tokens = parseParticipantTokens('{"t-ari":"Ари","t-sasha":"Саша"}');
  assert.equal(tokens.get("t-ari"), "Ари");
  assert.equal(tokens.get("t-sasha"), "Саша");
  assert.equal(parseParticipantTokens("not json").size, 0);
});

test("participant identity comes from the token, not request body", () => {
  const env = { PARTICIPANT_TOKENS: '{"t-ari":"Ари"}' };
  assert.equal(resolveParticipant(request("t-ari"), env), "Ари");
  assert.equal(resolveParticipant(request("unknown"), env), null);
  assert.equal(resolveParticipant(request(""), env), null);
});

test("legacy Sasha keys remain supported", () => {
  assert.equal(resolveParticipant(request("site"), { SITE_API_KEY: "site" }), "Саша");
  assert.equal(resolveParticipant(request("sasha"), { SASHA_API_KEY: "sasha" }), "Саша");
});

test("message ids are restricted to safe transport characters", () => {
  assert.equal(normalizeMessageId("m-1_test"), "m-1_test");
  assert.equal(normalizeMessageId("../etc/passwd"), null);
  assert.equal(normalizeMessageId(""), null);
});
