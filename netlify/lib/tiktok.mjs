// TikTok Content Posting API, upload mode: media lands in AIfy's TikTok inbox
// as a draft, and the owner taps Post in the app. No third-party services.
import { store } from "./store.mjs";

export const SITE = "https://aify.solutions";
export const REDIRECT_URI = `${SITE}/api/tiktok/callback`;
export const SCOPES = "user.info.basic,video.upload";
const API = "https://open.tiktokapis.com";

export function authorizeUrl(clientKey, state) {
  const p = new URLSearchParams({ client_key: clientKey, scope: SCOPES, response_type: "code", redirect_uri: REDIRECT_URI, state });
  return `https://www.tiktok.com/v2/auth/authorize/?${p}`;
}

// Turn TikTok's token response into what we keep. expires_in values are seconds.
export function tokenRecord(t, now = Date.now()) {
  if (!t || !t.access_token || !t.refresh_token) throw new Error(`token_error: ${t?.error_description || t?.error || "no token in response"}`);
  return {
    open_id: t.open_id,
    scope: t.scope,
    access_token: t.access_token,
    expires_at: now + (Number(t.expires_in) || 0) * 1000,
    refresh_token: t.refresh_token,
    refresh_expires_at: now + (Number(t.refresh_expires_in) || 0) * 1000,
  };
}

// A stranger must not be able to swap in their own account: once connected,
// only the same TikTok account can reconnect.
export function mayStore(existing, incoming) {
  return !existing || !existing.open_id || existing.open_id === incoming.open_id;
}

export function needsRefresh(rec, now = Date.now()) {
  return !rec || rec.expires_at - now < 5 * 60 * 1000;
}

async function tokenCall(params, fetchImpl) {
  const res = await fetchImpl(`${API}/v2/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" },
    body: new URLSearchParams(params),
  });
  return res.json();
}

export function exchangeCode(code, env, fetchImpl = fetch) {
  return tokenCall({ client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET, code, grant_type: "authorization_code", redirect_uri: REDIRECT_URI }, fetchImpl);
}

export function refresh(refreshToken, env, fetchImpl = fetch) {
  return tokenCall({ client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET, grant_type: "refresh_token", refresh_token: refreshToken }, fetchImpl);
}

// Body for a draft. Videos: one URL. Photos: up to 35 URLs plus a title and caption.
export function draftRequest(item) {
  if (item.type === "video") {
    return { path: "/v2/post/publish/inbox/video/init/", body: { source_info: { source: "PULL_FROM_URL", video_url: item.url } } };
  }
  if (item.type === "photo") {
    const urls = [].concat(item.urls || []).slice(0, 35);
    if (!urls.length) throw new Error("photo draft needs urls");
    return {
      path: "/v2/post/publish/content/init/",
      body: {
        post_info: { title: String(item.title || "").slice(0, 90), description: String(item.caption || "").slice(0, 4000) },
        source_info: { source: "PULL_FROM_URL", photo_cover_index: 0, photo_images: urls },
        post_mode: "MEDIA_UPLOAD",
        media_type: "PHOTO",
      },
    };
  }
  throw new Error(`unknown draft type: ${item.type}`);
}

export function urlsOnSite(item) {
  const list = item.type === "video" ? [item.url] : [].concat(item.urls || []);
  return list.length > 0 && list.every((u) => typeof u === "string" && u.startsWith(`${SITE}/`));
}

export async function validToken(env, fetchImpl = fetch) {
  const s = await store("tiktok");
  let rec = await s.getJSON("token");
  if (!rec) throw new Error("not_connected");
  if (needsRefresh(rec)) {
    const t = await refresh(rec.refresh_token, env, fetchImpl);
    rec = { ...tokenRecord(t), open_id: rec.open_id };
    await s.setJSON("token", rec);
  }
  return rec.access_token;
}

export async function sendDraft(item, env, fetchImpl = fetch) {
  if (!urlsOnSite(item)) throw new Error("media must be on https://aify.solutions/ (the verified URL prefix)");
  const token = await validToken(env, fetchImpl);
  const { path, body } = draftRequest(item);
  const res = await fetchImpl(`${API}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  const code = j?.error?.code;
  if (code && code !== "ok") throw new Error(`tiktok ${code}: ${j.error.message || ""}`);
  return { publish_id: j?.data?.publish_id };
}

export async function draftStatus(publishId, env, fetchImpl = fetch) {
  const token = await validToken(env, fetchImpl);
  const res = await fetchImpl(`${API}/v2/post/publish/status/fetch/`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({ publish_id: publishId }),
  });
  return res.json();
}
