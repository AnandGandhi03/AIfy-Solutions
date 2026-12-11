// /api/tiktok/login     -> sends the owner to TikTok to approve AIfy Publisher
// /api/tiktok/callback  -> TikTok sends them back here; we keep the token in Netlify Blobs
// /api/tiktok/draft     -> (key required) sends a video or photos to the TikTok inbox
// /api/tiktok/status    -> (key required) connection and draft status
import { store } from "../../lib/store.mjs";
import { json } from "../../lib/http.mjs";
import { authorizeUrl, exchangeCode, tokenRecord, mayStore, sendDraft, draftStatus } from "../../lib/tiktok.mjs";

export const config = { path: ["/api/tiktok/login", "/api/tiktok/callback", "/api/tiktok/draft", "/api/tiktok/status"] };

const page = (title, body) => new Response(
  `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>` +
  `<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;line-height:1.5"><h1 style="font-size:1.4rem">${title}</h1><p>${body}</p></body>`,
  { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

function keyOk(req) {
  const want = process.env.TIKTOK_PUBLISH_KEY;
  const got = req.headers.get("x-publish-key") || "";
  return Boolean(want) && got.length === want.length && got === want;
}

export default async (req) => {
  const url = new URL(req.url);
  const env = process.env;
  const s = await store("tiktok");

  if (url.pathname === "/api/tiktok/login") {
    if (!env.TIKTOK_CLIENT_KEY || !env.TIKTOK_CLIENT_SECRET) return page("Not set up yet", "TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET are missing in Netlify.");
    const state = crypto.randomUUID();
    await s.setJSON(`state-${state}`, { at: Date.now() });
    return Response.redirect(authorizeUrl(env.TIKTOK_CLIENT_KEY, state), 302);
  }

  if (url.pathname === "/api/tiktok/callback") {
    const state = url.searchParams.get("state") || "";
    const saved = state ? await s.getJSON(`state-${state}`) : null;
    if (!saved || Date.now() - saved.at > 15 * 60 * 1000) return page("Link expired", "Open aify.solutions/api/tiktok/login again.");
    await s.delete(`state-${state}`);
    if (url.searchParams.get("error")) return page("Not connected", `TikTok said: ${url.searchParams.get("error_description") || url.searchParams.get("error")}`);
    try {
      const rec = tokenRecord(await exchangeCode(url.searchParams.get("code"), env));
      const existing = await s.getJSON("token");
      if (!mayStore(existing, rec)) return page("Different account", "A different TikTok account is already connected. Nothing changed.");
      await s.setJSON("token", rec);
      console.log(`TikTok connected, scopes: ${rec.scope}`);
      return page("TikTok connected", "AIfy Publisher can now send drafts to your TikTok inbox. You can close this page.");
    } catch (e) {
      console.log(`TikTok callback failed: ${e.message}`);
      return page("Not connected", "TikTok didn't return a token. Try the login link again.");
    }
  }

  if (!keyOk(req)) return json({ error: "forbidden" }, 403);

  if (url.pathname === "/api/tiktok/status") {
    const rec = await s.getJSON("token");
    const out = { connected: Boolean(rec), scope: rec?.scope, refresh_expires_at: rec?.refresh_expires_at ? new Date(rec.refresh_expires_at).toISOString() : null };
    const id = url.searchParams.get("publish_id");
    if (id) out.draft = await draftStatus(id, env).catch((e) => ({ error: e.message }));
    return json(out);
  }

  if (url.pathname === "/api/tiktok/draft" && req.method === "POST") {
    let item; try { item = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
    try { return json(await sendDraft(item, env)); }
    catch (e) { console.log(`TikTok draft failed: ${e.message}`); return json({ error: e.message }, 502); }
  }
  return json({ error: "not_found" }, 404);
};
