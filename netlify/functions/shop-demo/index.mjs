// Live tire shop demo (web voice call on /tire-shop-demo). Same engine as /api/demo, different shop.
// GET  /api/shop-demo -> { greeting }
// POST /api/shop-demo { messages } -> SSE: text deltas, tool status, workflow steps
import { SHOP_PROMPT, SHOP_GREETING } from "../../lib/shop/prompt.mjs";
import { SHOP_TOOLS, makeShopTools } from "../../lib/shop/tools.mjs";
import { runAgent, sanitizeMessages, withCallLog } from "../../lib/llm.mjs";
import { guard, json, corsHeaders, sseResponse, dailyLimit } from "../../lib/http.mjs";

export const config = { path: "/api/shop-demo" };

export default async (req) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "GET") return json({ greeting: SHOP_GREETING }, 200, { ...corsHeaders(origin), "cache-control": "public, max-age=300" });
  const early = guard(req); if (early) return early;
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, corsHeaders(origin));
  let body; try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400, corsHeaders(origin)); }
  const raw = Array.isArray(body && body.messages) ? body.messages.slice(-40) : [];
  if (raw.length && raw[0] && raw[0].role === "assistant") raw.unshift({ role: "user", content: "(The call connects.)" });
  const messages = sanitizeMessages(raw, { maxTurns: 41, maxChars: 600 });
  if (!messages) return json({ error: "bad_messages" }, 400, corsHeaders(origin));
  // Shares its daily cap with the dealership demo.
  const limited = await dailyLimit(req, "demo", Number(process.env.DEMO_DAILY_LIMIT || 150), corsHeaders(origin)); if (limited) return limited;

  return sseResponse(origin, async (send) => {
    await runAgent({
      system: SHOP_PROMPT({ now: new Date() }),
      messages: withCallLog(messages, body.done), tools: SHOP_TOOLS, runTool: makeShopTools(),
      model: process.env.DEMO_MODEL || "claude-haiku-5-5",
      maxTokens: 400, maxRounds: 6,
      onText: (delta) => send({ type: "text", delta }),
      onTool: (name) => send({ type: "tool", name }),
      onToolResult: (name, input, out) => { if (out && out.step) send({ type: "step", ...out.step }); },
    });
  });
};
