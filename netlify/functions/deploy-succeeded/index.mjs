// Netlify runs this after every successful deploy (event-triggered function).
// On production deploys it submits changed sitemap URLs to IndexNow.
import { SITE, parseSitemap, pickUrls, submit } from "../../lib/indexnow.mjs";
import { store } from "../../lib/store.mjs";

export default async (req) => {
  let deploy = {};
  try { deploy = (await req.json())?.payload || {}; } catch {}
  if (deploy.context && deploy.context !== "production") {
    console.log(`IndexNow: skipped (${deploy.context} deploy)`);
    return new Response("skipped");
  }
  try {
    const xml = await (await fetch(`${SITE}/sitemap.xml`, { headers: { "cache-control": "no-cache" } })).text();
    const s = await store("indexnow");
    const last = await s.getJSON("last");
    const urls = pickUrls(parseSitemap(xml), last?.date);
    const r = await submit(urls);
    console.log(`IndexNow: ${urls.length} URL(s) submitted, status ${r.status}`);
    if (r.ok) await s.setJSON("last", { date: new Date().toISOString().slice(0, 10), count: urls.length, deploy: deploy.id || null });
    return new Response(`IndexNow ${r.status}`);
  } catch (e) {
    console.log(`IndexNow: failed, ${e.message}`);
    return new Response("error"); // never fail the deploy over this
  }
};
