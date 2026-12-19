// "Try Ify with your website": reads a business's site, builds a profile, then Ify answers a demo call as that business.
// POST /api/try { action: "learn", url }              -> SSE: progress, profile {id, profile, greeting}
// POST /api/try { action: "talk", id, messages }      -> SSE: text deltas, tool status, live-view steps
// GET  /api/try?id=...                                -> { profile, greeting }
import { readSite } from "../../lib/trybiz/site.mjs";
import { buildProfile } from "../../lib/trybiz/profile.mjs";
import { tryPrompt, greeting } from "../../lib/trybiz/prompt.mjs";
import { TRY_TOOLS, makeTryTools } from "../../lib/trybiz/tools.mjs";
import { runAgent, sanitizeMessages } from "../../lib/llm.mjs";
import { guard, json, corsHeaders, sseResponse, dailyLimit } from "../../lib/http.mjs";
import { store } from "../../lib/store.mjs";

export const config = { path: "/api/try" };
const DAY_MS = 24 * 3600 * 1000;
const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

async function globalCap(name, limit) {
  try {
    const s = await store("limits"); const key = `${name}-global-${new Date().toISOString().slice(0, 10)}`;
    const used = (await s.getJSON(key)) || 0; if (used >= limit) return true;
    await s.setJSON(key, used + 1);
  } catch {}
  return false;
}
const ERR = {
  bad_url: "That doesn't look like a website address. Try something like yourbusiness.com.",
  not_found: "We couldn't find that website. Check the address and try again.",
  blocked: "We can't read that address.", bad_redirect: "That website redirected somewhere we can't read.",
  not_html: "That address isn't a web page.", too_many_redirects: "That website redirected too many times.",
  thin: "We couldn't find enough about the business on that site. Try your homepage, or another page that lists your services.",
};

export default async (req) => {
  const origin = req.headers.get("origin") || ""; const cors = corsHeaders(origin);
  const early = guard(req); if (early) return early;
  const s = await store("trybiz");

  if (req.method === "GET") {
    const id = new URL(req.url).searchParams.get("id") || "";
    const rec = /^[a-f0-9]{16}$/.test(id) ? await s.getJSON(`p-${id}`) : null;
    if (!rec || Date.now() - rec.at > 7 * DAY_MS) return json({ error: "not_found" }, 404, cors);
    return json({ id, profile: rec.profile, greeting: greeting(rec.profile), url: rec.url }, 200, cors);
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, cors);
  let body; try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400, cors); }

  if (body && body.action === "learn") {
    const limited = await dailyLimit(req, "try-learn", Number(process.env.TRY_LEARN_DAILY_LIMIT || 8), cors); if (limited) return limited;
    if (await globalCap("try-learn", Number(process.env.TRY_LEARN_GLOBAL_LIMIT || 400))) return json({ error: "rate_limited" }, 429, cors);
    const input = String(body.url || "").slice(0, 300);
    return sseResponse(origin, async (send) => {
      send({ type: "progress", stage: "reading" });
      let site;
      try { site = await readSite(input); }
      catch (e) { const code = String(e.message || ""); send({ type: "fail", code, message: ERR[code] || "We couldn't open that website just now. Try again, or try another page of your site." }); return; }
      const cached = await s.getJSON(`h-${site.host}`).catch(() => null);
      if (cached && Date.now() - cached.at < DAY_MS) {
        const rec = await s.getJSON(`p-${cached.id}`);
        if (rec) { send({ type: "profile", id: cached.id, profile: rec.profile, greeting: greeting(rec.profile), pages: site.pages }); return; }
      }
      send({ type: "progress", stage: "learning", pages: site.pages, words: site.words });
      if (site.words < 40) { send({ type: "fail", code: "thin", message: ERR.thin }); return; }
      const profile = await buildProfile(site);
      if (!profile.enough) { send({ type: "fail", code: "thin", message: ERR.thin }); return; }
      const id = newId(); const at = Date.now();
      await s.setJSON(`p-${id}`, { at, url: site.url, profile });
      await s.setJSON(`h-${site.host}`, { at, id });
      console.log(`TRY learned ${site.host} (${site.pages} pages) -> ${profile.business_name} / ${profile.business_type}`);
      send({ type: "profile", id, profile, greeting: greeting(profile), pages: site.pages });
    });
  }

  if (body && body.action === "talk") {
    const id = String(body.id || "");
    const rec = /^[a-f0-9]{16}$/.test(id) ? await s.getJSON(`p-${id}`) : null;
    if (!rec) return json({ error: "not_found" }, 404, cors);
    const raw = Array.isArray(body.messages) ? body.messages.slice(-40) : [];
    if (raw.length && raw[0] && raw[0].role === "assistant") raw.unshift({ role: "user", content: "(The call connects.)" });
    const messages = sanitizeMessages(raw, { maxTurns: 41, maxChars: 600 });
    if (!messages) return json({ error: "bad_messages" }, 400, cors);
    const limited = await dailyLimit(req, "try-talk", Number(process.env.TRY_TALK_DAILY_LIMIT || 120), cors); if (limited) return limited;
    return sseResponse(origin, async (send) => {
      await runAgent({
        system: tryPrompt(rec.profile, new Date()), messages, tools: TRY_TOOLS, runTool: makeTryTools(rec.profile),
        model: process.env.TRY_MODEL || process.env.DEMO_MODEL || "claude-haiku-5-5", maxTokens: 400, maxRounds: 6,
        onText: (delta) => send({ type: "text", delta }),
        onTool: (name) => send({ type: "tool", name }),
        onToolResult: (name, input, out) => { if (out && out.step) send({ type: "step", ...out.step }); },
      });
    });
  }
  return json({ error: "bad_action" }, 400, cors);
};
