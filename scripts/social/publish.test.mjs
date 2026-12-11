import { describe, it } from "node:test";
import assert from "node:assert/strict";
// Tiny expect() so the tests run on Node's built-in runner: node --test scripts/social/publish.test.mjs
const expect = (v) => ({
  toEqual: (w) => assert.deepEqual(v, w),
  toBe: (w) => assert.equal(v, w),
  toMatchObject: (w) => { for (const k of Object.keys(w)) assert.deepEqual(v[k], w[k], k); },
  not: { toEqual: (w) => assert.notDeepEqual(v, w) },
  rejects: { toThrow: (msg) => assert.rejects(v, (e) => e.message.includes(msg)) },
});
import { readFileSync } from 'node:fs';
import { check, plan, client, findInstagramId, LATE_LIMIT_MS } from './publish.mjs';

const queue = JSON.parse(readFileSync(new URL('../../social/queue.json', import.meta.url), 'utf8'));
const reel = { id: 'r', at: '2026-11-17T19:30:00-08:00', type: 'reel', video: 'https://aify.solutions/a.mp4', caption: 'Meet Ify.\n\nmore' };
const at = Date.parse(reel.at);

describe('social queue', () => {
  it('every entry in social/queue.json is valid and ids are unique', () => {
    expect(queue.flatMap(check)).toEqual([]);
    expect(new Set(queue.map((q) => q.id)).size).toBe(queue.length);
  });
  it('first caption lines are unique (they identify posts)', () => {
    const first = queue.map((q) => q.caption.split('\n')[0].trim().toLowerCase());
    expect(new Set(first).size).toBe(first.length);
  });
  it('rejects bad entries', () => {
    expect(check({ ...reel, video: 'http://x' })).not.toEqual([]);
    expect(check({ ...reel, at: '2026-11-17T19:30:00' })).not.toEqual([]);
    expect(check({ id: 'c', at: reel.at, type: 'carousel', images: ['https://a'], caption: 'x' })).not.toEqual([]);
    expect(check({ ...reel, type: 'story' })).not.toEqual([]);
  });
});

describe('plan', () => {
  it('waits until the post time', () => {
    expect(plan([reel], at - 1).due).toEqual([]);
    expect(plan([reel], at).due).toEqual([reel]);
  });
  it('skips posts already on the account, matched by first caption line', () => {
    const p = plan([reel], at + 60_000, ['meet ify.\n\nsomething else']);
    expect(p.due).toEqual([]); expect(p.done).toEqual([reel]);
  });
  it('flags posts more than 6 hours late instead of posting them', () => {
    const p = plan([reel], at + LATE_LIMIT_MS + 1);
    expect(p.due).toEqual([]); expect(p.late).toEqual([reel]);
  });
  it('holds paused posts', () => {
    expect(plan([{ ...reel, paused: true }], at + 1).due).toEqual([]);
  });
});

describe('client', () => {
  function fakeFetch() {
    const calls = []; let n = 0;
    const fetchImpl = async (url, opts = {}) => {
      const u = new URL(String(url)), body = opts.body ? Object.fromEntries(opts.body) : Object.fromEntries(u.searchParams);
      calls.push({ method: opts.method ?? 'GET', path: u.pathname, body });
      let json = {};
      if (opts.method === 'POST' && u.pathname.endsWith('/media')) json = { id: `c${++n}` };
      else if (u.pathname.endsWith('/media_publish')) json = { id: 'm1' };
      else if (body.fields === 'status_code,status') json = { status_code: calls.filter((c) => c.path === u.pathname).length > 1 ? 'FINISHED' : 'IN_PROGRESS' };
      else if (body.fields === 'permalink') json = { permalink: 'https://www.instagram.com/p/x/' };
      return { ok: true, json: async () => json };
    };
    return { calls, fetchImpl };
  }
  it('publishes a carousel: children, container, wait, publish', async () => {
    const { calls, fetchImpl } = fakeFetch();
    const ig = client({ token: 't', fetchImpl, sleep: async () => {} });
    const r = await ig.publish('42', { type: 'carousel', images: ['https://a/1.jpg', 'https://a/2.jpg'], caption: 'hi' });
    expect(r).toEqual({ id: 'm1', permalink: 'https://www.instagram.com/p/x/' });
    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts.map((c) => c.path)).toEqual(['/42/media', '/42/media', '/42/media', '/42/media_publish']);
    expect(posts[0].body).toMatchObject({ image_url: 'https://a/1.jpg', is_carousel_item: 'true', access_token: 't' });
    expect(posts[2].body).toMatchObject({ media_type: 'CAROUSEL', children: 'c1,c2', caption: 'hi' });
    expect(posts[3].body).toMatchObject({ creation_id: 'c3' });
  });
  it('publishes a reel with a thumbnail offset', async () => {
    const { calls, fetchImpl } = fakeFetch();
    await client({ token: 't', fetchImpl, sleep: async () => {} }).publish('42', { ...reel, thumbOffsetMs: 1200 });
    expect(calls.find((c) => c.method === 'POST').body).toMatchObject({ media_type: 'REELS', video_url: reel.video, thumb_offset: '1200', share_to_feed: 'true' });
  });
  it('surfaces API errors', async () => {
    const fetchImpl = async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'Invalid OAuth access token' } }) });
    await expect(client({ token: 't', fetchImpl }).me()).rejects.toThrow('Invalid OAuth access token');
  });
  it('uses graph.facebook.com and the account ID with a Unified login token', async () => {
    const calls = [];
    const fetchImpl = async (url, opts = {}) => {
      const u = new URL(String(url)); calls.push(u.host + u.pathname);
      const json = u.pathname.endsWith('/media') ? { data: [{ caption: 'hello\nmore' }] } : { id: '178', username: 'crowwlife' };
      return { ok: true, json: async () => json };
    };
    const ig = client({ token: 't', userId: '178', fetchImpl });
    expect(await ig.me()).toEqual({ user_id: '178', username: 'crowwlife' });
    expect(await ig.recentCaptions()).toEqual(['hello\nmore']);
    expect(calls).toEqual(['graph.facebook.com/178', 'graph.facebook.com/178/media']);
  });
});

describe('findInstagramId', () => {
  it('returns the Instagram account linked to the token\'s Page', async () => {
    const fetchImpl = async () => ({ json: async () => ({ data: [{ name: 'AIfy' }, { name: 'AIfy', instagram_business_account: { id: '178', username: 'aifysolutions' } }] }) });
    expect(await findInstagramId('EAAx', '', fetchImpl)).toBe('178');
  });
  it('explains when no Page has Instagram linked', async () => {
    const fetchImpl = async () => ({ json: async () => ({ data: [{ name: 'AIfy' }] }) });
    await expect(findInstagramId('EAAx', '', fetchImpl)).rejects.toThrow('no Facebook Page');
  });
});

it('tiktok mapping', async () => {
  const { tiktokItem, sendTikTok } = await import('./publish.mjs');
  expect(tiktokItem({ type: 'reel', video: 'https://aify.solutions/v.mp4', caption: 'x' })).toEqual({ type: 'video', url: 'https://aify.solutions/v.mp4' });
  const c = tiktokItem({ type: 'carousel', images: ['https://aify.solutions/a.jpg'], caption: 'Start here. #AI\nmore' });
  expect(c.type).toBe('photo'); expect(c.title).toBe('Start here.'); expect(c.urls.length).toBe(1);
  const one = tiktokItem({ type: 'image', image: 'https://aify.solutions/b.jpg', caption: 'Hi' });
  expect(one.urls).toEqual(['https://aify.solutions/b.jpg']);
  let sent; const id = await sendTikTok({ type: 'image', image: 'https://aify.solutions/b.jpg', caption: 'Hi' }, 'k', async (u, i) => { sent = { u, i }; return { ok: true, json: async () => ({ publish_id: 'p1' }) }; });
  expect(id).toBe('p1'); expect(sent.i.headers['x-publish-key']).toBe('k');
});
