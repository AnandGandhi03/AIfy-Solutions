import test from "node:test";
import assert from "node:assert/strict";
import { aiAccess } from "./ai-key.mjs";
const GW = { NETLIFY_AI_GATEWAY_KEY: "gw", NETLIFY_AI_GATEWAY_URL: "https://site.test/.netlify/ai/" };

test("uses your own key, straight to Anthropic", () => {
  assert.deepEqual(aiAccess({ ANTHROPIC_API_KEY: "mine", ...GW }), { key: "mine", url: "https://api.anthropic.com/v1/messages" });
});
test("uses the gateway's Anthropic settings when they're there", () => {
  assert.deepEqual(aiAccess({ ANTHROPIC_API_KEY: "gw", ANTHROPIC_BASE_URL: "https://site.test/.netlify/ai" }), { key: "gw", url: "https://site.test/.netlify/ai/v1/messages" });
});
test("falls back to the general gateway pair", () => {
  assert.deepEqual(aiAccess(GW), { key: "gw", url: "https://site.test/.netlify/ai/v1/messages" });
});
test("never sends a gateway key without the gateway's address", () => {
  assert.equal(aiAccess({ NETLIFY_AI_GATEWAY_KEY: "gw" }), null);
  assert.equal(aiAccess({}), null);
});
