// IndexNow: tell Bing (and Yandex, Seznam, Naver) which pages changed after each deploy.
// Bing's index feeds ChatGPT search and Copilot, so fresh pages reach AI answers sooner.
export const INDEXNOW_KEY = "7bc4d0b90c7982bc8176414fbcafc99a";
export const SITE = "https://aify.solutions";

export function parseSitemap(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = m[1].match(/<loc>\s*([^<\s]+)\s*<\/loc>/)?.[1];
    const lastmod = m[1].match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/)?.[1] || null;
    if (loc) out.push({ loc, lastmod });
  }
  return out;
}

// URLs changed since the last submission (YYYY-MM-DD). No record yet = submit everything once.
export function pickUrls(entries, since) {
  const host = new URL(SITE).host;
  return entries
    .filter((e) => { try { return new URL(e.loc).host === host; } catch { return false; } })
    .filter((e) => !since || !e.lastmod || e.lastmod.slice(0, 10) >= since)
    .map((e) => e.loc);
}

export function buildBody(urls) {
  return {
    host: new URL(SITE).host,
    key: INDEXNOW_KEY,
    keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`,
    urlList: urls.slice(0, 10000),
  };
}

export async function submit(urls, fetchImpl = fetch) {
  if (!urls.length) return { status: 0, skipped: true };
  const res = await fetchImpl("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(buildBody(urls)),
  });
  return { status: res.status, ok: res.status === 200 || res.status === 202 };
}
