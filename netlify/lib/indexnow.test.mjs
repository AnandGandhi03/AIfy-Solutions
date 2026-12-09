import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { INDEXNOW_KEY, parseSitemap, pickUrls, buildBody, submit } from "./indexnow.mjs";

const xml = readFileSync(new URL("../../public/sitemap.xml", import.meta.url), "utf8");

test("key file exists and matches", () => {
  assert.equal(readFileSync(new URL(`../../public/${INDEXNOW_KEY}.txt`, import.meta.url), "utf8"), INDEXNOW_KEY);
  assert.match(INDEXNOW_KEY, /^[a-f0-9]{32}$/);
});
test("parses the real sitemap", () => {
  const e = parseSitemap(xml);
  assert.ok(e.length > 10);
  assert.ok(e.every((x) => x.loc.startsWith("https://aify.solutions/")));
});
test("first run submits everything, later runs only changed", () => {
  const e = [{ loc: "https://aify.solutions/a", lastmod: "2026-12-01" }, { loc: "https://aify.solutions/b", lastmod: "2026-12-09" }, { loc: "https://evil.com/x", lastmod: "2026-12-09" }];
  assert.deepEqual(pickUrls(e, null), ["https://aify.solutions/a", "https://aify.solutions/b"]);
  assert.deepEqual(pickUrls(e, "2026-12-05"), ["https://aify.solutions/b"]);
});
test("body and submit", async () => {
  const b = buildBody(["https://aify.solutions/"]);
  assert.equal(b.host, "aify.solutions");
  assert.equal(b.keyLocation, `https://aify.solutions/${INDEXNOW_KEY}.txt`);
  let sent;
  const r = await submit(["https://aify.solutions/"], async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return { status: 202 }; });
  assert.equal(sent.url, "https://api.indexnow.org/indexnow");
  assert.ok(r.ok);
  assert.ok((await submit([])).skipped);
});
