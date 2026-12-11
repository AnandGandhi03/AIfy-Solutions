import test from "node:test";
import assert from "node:assert/strict";
import { authorizeUrl, tokenRecord, mayStore, needsRefresh, draftRequest, urlsOnSite, REDIRECT_URI } from "./tiktok.mjs";

test("authorize url carries scopes, redirect and state", () => {
  const u = new URL(authorizeUrl("ck123", "st"));
  assert.equal(u.searchParams.get("scope"), "user.info.basic,video.upload");
  assert.equal(u.searchParams.get("redirect_uri"), REDIRECT_URI);
  assert.equal(u.searchParams.get("state"), "st");
});
test("token record and errors", () => {
  const r = tokenRecord({ open_id: "o", access_token: "a", refresh_token: "r", expires_in: 86400, refresh_expires_in: 31536000, scope: "video.upload" }, 0);
  assert.equal(r.expires_at, 86400000);
  assert.throws(() => tokenRecord({ error: "invalid_grant" }), /invalid_grant/);
});
test("only the same account can reconnect", () => {
  assert.ok(mayStore(null, { open_id: "a" }));
  assert.ok(mayStore({ open_id: "a" }, { open_id: "a" }));
  assert.ok(!mayStore({ open_id: "a" }, { open_id: "b" }));
});
test("refresh window", () => {
  assert.ok(needsRefresh({ expires_at: 1000 }, 0));
  assert.ok(!needsRefresh({ expires_at: 3600_000 }, 0));
});
test("draft bodies", () => {
  const v = draftRequest({ type: "video", url: "https://aify.solutions/social/x.mp4" });
  assert.equal(v.path, "/v2/post/publish/inbox/video/init/");
  assert.equal(v.body.source_info.source, "PULL_FROM_URL");
  const p = draftRequest({ type: "photo", urls: ["https://aify.solutions/a.jpg"], title: "t", caption: "c" });
  assert.equal(p.body.post_mode, "MEDIA_UPLOAD");
  assert.equal(p.body.media_type, "PHOTO");
  assert.throws(() => draftRequest({ type: "gif" }));
});
test("media must be on the verified site", () => {
  assert.ok(urlsOnSite({ type: "video", url: "https://aify.solutions/social/x.mp4" }));
  assert.ok(!urlsOnSite({ type: "video", url: "https://evil.com/x.mp4" }));
  assert.ok(!urlsOnSite({ type: "photo", urls: [] }));
});
