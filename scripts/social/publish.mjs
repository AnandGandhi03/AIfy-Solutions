// Publishes due AIfy Solutions Instagram posts from social/queue.json through Meta's official
// Instagram API (Instagram Login, graph.instagram.com). Free, no third party.
//
// Types: image, reel, carousel. Stories aren't queued: they have no caption to
// recognise them by, and their stickers have to be added in the app anyway.
//
// Runs from .github/workflows/social-publish.yml every 15 minutes. Stateless: a
// post counts as already published when the account has a recent post whose
// caption starts with the same first line, so a re-run (or a post made by hand
// or by another tool) never doubles up.
//
// Env: IG_ACCESS_TOKEN (required to publish), IG_USER_ID (set it when the token
// comes from Meta's newer "Unified login" / a system user: calls then go to
// graph.facebook.com for that Instagram account, and the token never expires),
// IG_GRAPH_VERSION (optional, e.g. "v24.0"; empty uses the app's default),
// DRY_RUN=1 (log only), NOW (ISO, tests).
import { readFile } from 'node:fs/promises';

export const LATE_LIMIT_MS = 6 * 3600_000; // skip (and flag) a post more than 6 h past its time
const POLL_MS = 5000, POLL_TRIES = 60; // wait up to 5 min for Instagram to process media

const firstLine = (s = '') => s.split('\n').find((l) => l.trim())?.trim().toLowerCase() ?? '';

/** Validate one queue entry; returns a list of problems (empty = fine). */
export function check(item) {
  const errs = [];
  if (!item.id) errs.push('missing id');
  if (!item.at || Number.isNaN(Date.parse(item.at))) errs.push(`${item.id}: "at" must be an ISO time with offset`);
  else if (!/[zZ]|[+-]\d\d:\d\d$/.test(item.at)) errs.push(`${item.id}: "at" needs a UTC offset, e.g. -07:00 for Vancouver`);
  const https = (u) => typeof u === 'string' && u.startsWith('https://');
  switch (item.type) {
    case 'image': if (!https(item.image)) errs.push(`${item.id}: image needs an https URL`); break;
    case 'reel': if (!https(item.video)) errs.push(`${item.id}: video needs an https URL`); break;
    case 'carousel':
      if (!Array.isArray(item.images) || item.images.length < 2 || item.images.length > 10 || !item.images.every(https))
        errs.push(`${item.id}: carousel needs 2 to 10 https image URLs`);
      break;
    default: errs.push(`${item.id}: unknown type "${item.type}"`);
  }
  if (!item.caption) errs.push(`${item.id}: caption is required`);
  if ((item.caption ?? '').length > 2200) errs.push(`${item.id}: caption is over 2,200 characters`);
  return errs;
}

/** Which queue entries to publish now, skip as too late, or leave for later. */
export function plan(queue, now, recentCaptions = []) {
  const seen = new Set(recentCaptions.map(firstLine).filter(Boolean));
  const due = [], late = [], done = [];
  for (const item of queue) {
    if (item.paused) continue;
    const at = Date.parse(item.at);
    if (at > now) continue;
    if (seen.has(firstLine(item.caption))) { done.push(item); continue; }
    if (now - at > LATE_LIMIT_MS) { late.push(item); continue; }
    due.push(item);
  }
  return { due, late, done };
}

export async function findInstagramId(token, version = '', fetchImpl = fetch) {
  const base = `https://graph.facebook.com${version ? `/${version}` : ''}`;
  const res = await fetchImpl(`${base}/me/accounts?fields=name,instagram_business_account{id,username}&access_token=${encodeURIComponent(token)}`);
  const json = await res.json().catch(() => ({}));
  if (json.error) throw new Error(`GET /me/accounts: ${json.error.message}`);
  const ig = (json.data ?? []).map((p) => p.instagram_business_account).filter(Boolean);
  if (!ig.length) throw new Error('This token can see no Facebook Page with an Instagram account linked. Link @aifysolutions to the Page and give the token pages_show_list and instagram_basic, or use an Instagram-login token (starts with IGAA).');
  return ig[0].id;
}

export function client({ token, userId = '', version = '', fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  // Instagram Login tokens use graph.instagram.com and /me. Unified login (system-user)
  // tokens use graph.facebook.com with the Instagram account's ID.
  const host = userId ? 'graph.facebook.com' : 'graph.instagram.com';
  const base = `https://${host}${version ? `/${version}` : ''}`;
  const self = userId ? `/${userId}` : '/me';
  async function call(method, path, params = {}) {
    const url = new URL(base + path);
    const body = new URLSearchParams({ ...params, access_token: token });
    const res = method === 'GET'
      ? await fetchImpl(`${url}?${body}`)
      : await fetchImpl(url, { method, body });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) throw new Error(`${method} ${path}: ${json.error?.message ?? res.status}`);
    return json;
  }
  async function waitReady(id) {
    for (let i = 0; i < POLL_TRIES; i++) {
      const { status_code: s, status } = await call('GET', `/${id}`, { fields: 'status_code,status' });
      if (s === 'FINISHED') return;
      if (s === 'ERROR' || s === 'EXPIRED') throw new Error(`media ${id} ${s}: ${status ?? ''}`);
      await sleep(POLL_MS);
    }
    throw new Error(`media ${id} still processing after ${(POLL_MS * POLL_TRIES) / 1000} s`);
  }
  return {
    call,
    async me() {
      if (!userId) return call('GET', '/me', { fields: 'user_id,username' });
      const { id, username } = await call('GET', self, { fields: 'id,username' });
      return { user_id: id, username };
    },
    async recentCaptions() {
      const { data = [] } = await call('GET', `${self}/media`, { fields: 'caption,timestamp', limit: '50' });
      return data.map((m) => m.caption ?? '');
    },
    async publish(userId, item) {
      let creation;
      if (item.type === 'carousel') {
        const children = [];
        for (const image_url of item.images) {
          const { id } = await call('POST', `/${userId}/media`, { image_url, is_carousel_item: 'true' });
          children.push(id);
        }
        for (const id of children) await waitReady(id);
        ({ id: creation } = await call('POST', `/${userId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption: item.caption }));
      } else if (item.type === 'reel') {
        const p = { media_type: 'REELS', video_url: item.video, caption: item.caption, share_to_feed: 'true' };
        if (item.coverUrl) p.cover_url = item.coverUrl; else if (Number.isInteger(item.thumbOffsetMs)) p.thumb_offset = String(item.thumbOffsetMs);
        ({ id: creation } = await call('POST', `/${userId}/media`, p));
      } else {
        ({ id: creation } = await call('POST', `/${userId}/media`, { image_url: item.image, caption: item.caption }));
      }
      await waitReady(creation);
      const { id } = await call('POST', `/${userId}/media_publish`, { creation_id: creation });
      const { permalink } = await call('GET', `/${id}`, { fields: 'permalink' }).catch(() => ({}));
      return { id, permalink };
    },
    /** Extends a long-lived token by 60 days. Instagram returns a token to use from now on. */
    async refresh() {
      const url = `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`;
      const res = await fetchImpl(url); const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) throw new Error(`token refresh: ${json.error?.message ?? res.status}`);
      return json; // { access_token, expires_in }
    },
  };
}

// TikTok: after an Instagram post goes out, send the same media to AIfy's TikTok
// inbox as a draft (the owner taps Post). Video drafts carry no caption, so the
// caption is printed for the owner to paste.
export function tiktokItem(item) {
  if (item.type === 'reel') return { type: 'video', url: item.video };
  const urls = item.type === 'carousel' ? item.images : [item.image];
  const first = String(item.caption ?? '').split('\n')[0].replace(/[#@]\S+/g, '').trim();
  return { type: 'photo', urls, title: first.slice(0, 90), caption: item.caption };
}

export async function sendTikTok(item, key, fetchImpl = fetch) {
  const res = await fetchImpl('https://aify.solutions/api/tiktok/draft', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-publish-key': key },
    body: JSON.stringify(tiktokItem(item)),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.publish_id) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j.publish_id;
}

async function main() {
  const queue = JSON.parse(await readFile(new URL('../../social/queue.json', import.meta.url), 'utf8'));
  const problems = queue.flatMap(check);
  if (problems.length) { for (const p of problems) console.log(`::error title=social/queue.json::${p}`); process.exit(1); }
  const token = (process.env.IG_ACCESS_TOKEN ?? '').trim().replace(/^["']|["']$/g, '');
  const now = process.env.NOW ? Date.parse(process.env.NOW) : Date.now();
  if (!token) {
    const pending = plan(queue, now).due.length;
    console.log(`::notice title=Instagram::IG_ACCESS_TOKEN isn't set, so nothing is published (${pending} post(s) due).`);
    return;
  }
  const version = process.env.IG_GRAPH_VERSION ?? '';
  let userId = (process.env.IG_USER_ID ?? '').trim();
  // Facebook-login / system-user tokens start with "EAA" and only work on graph.facebook.com
  // with the Instagram account's ID. Find that ID from the token's Pages if it isn't set.
  if (!userId && token.startsWith('EAA')) {
    userId = await findInstagramId(token, version);
    console.log(`Facebook-style token: using Instagram account ${userId}. Set IG_USER_ID to skip this lookup.`);
  }
  const ig = client({ token, userId, version });
  const me = await ig.me();
  const { due, late, done } = plan(queue, now, await ig.recentCaptions());
  const next = queue.filter((i) => !i.paused && Date.parse(i.at) > now).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
  console.log(`::notice title=Instagram::Connected to @${me.username}. ${due.length} due now${next ? `; next: ${next.id} at ${next.at}` : ''}.`);
  for (const item of done) console.log(`already on @${me.username}: ${item.id}`);
  for (const item of late) console.log(`::warning title=Instagram post skipped::${item.id} was due ${item.at}, over 6 h ago. Post it by hand or move its time.`);
  let failed = 0;
  for (const item of due) {
    if (process.env.DRY_RUN) { console.log(`would publish ${item.type} ${item.id}`); continue; }
    try {
      const { id, permalink } = await ig.publish(me.user_id ?? me.id, item);
      console.log(`::notice title=Published on Instagram::${item.id} → ${permalink ?? id}`);
      const ttKey = (process.env.TIKTOK_PUBLISH_KEY ?? '').trim();
      if (ttKey && !item.skipTikTok) {
        try {
          await sendTikTok(item, ttKey);
          console.log(`::notice title=TikTok draft sent::${item.id} is in the TikTok inbox${item.type === 'reel' ? ' (paste the caption below before posting)' : ''}.`);
          if (item.type === 'reel') console.log(`----- TikTok caption for ${item.id} -----\n${item.caption}\n----- end caption -----`);
        } catch (e) {
          console.log(`::warning title=TikTok draft failed::${item.id}: ${e.message}`);
        }
      }
    } catch (e) {
      failed++;
      console.log(`::error title=Instagram publish failed::${item.id}: ${e.message}`);
    }
  }
  if (failed) process.exit(1);
}

const HINT = ' Check in Meta Business settings that the system user is assigned the Instagram account (full control) and the app, and that the token has instagram_basic and instagram_content_publish. See social/README.md.';
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => {
  const hint = /does not exist|missing permissions|OAuthException|access token/i.test(e.message) ? HINT : '';
  console.log(`::error title=Instagram::${e.message}${hint}`); process.exit(1);
});
