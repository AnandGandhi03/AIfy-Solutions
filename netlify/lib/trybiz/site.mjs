// Reads a business's public website safely and turns it into plain text for the "Try Ify" demo.
// Guards: http(s) only, ports 80/443, public IPs only (checked on every redirect), 6 s timeout, 1.5 MB cap.
import { lookup } from "node:dns/promises";
import net from "node:net";

const MAX_BYTES = 1_500_000;
const UA = "Mozilla/5.0 (compatible; AIfyDemoBot/1.0; +https://aify.solutions/try)";

export function normalizeUrl(input) {
  let s = String(input || "").trim();
  if (!s || s.length > 300) return null;
  if (!/^[a-z]+:\/\//i.test(s)) s = "https://" + s;
  let u; try { u = new URL(s); } catch { return null; }
  if (!["http:", "https:"].includes(u.protocol)) return null;
  if (u.port && !["80", "443"].includes(u.port)) return null;
  if (u.username || u.password) return null;
  const h = u.hostname.toLowerCase();
  if (!h.includes(".") || /(^|\.)(localhost|local|internal|lan|home|corp|intranet)$/.test(h)) return null;
  if (net.isIP(h.replace(/^\[|\]$/g, ""))) return null; // no raw IP addresses
  u.hash = "";
  return u;
}

export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  const x = ip.toLowerCase();
  if (x === "::1" || x === "::") return true;
  if (x.startsWith("::ffff:")) return isPrivateIp(x.slice(7));
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x);
}

async function assertPublic(u) {
  const addrs = await lookup(u.hostname, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error("not_found");
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error("blocked");
}

export async function fetchPage(u, { fetchImpl = fetch, check = assertPublic, timeoutMs = 6000 } = {}) {
  let url = u;
  for (let hop = 0; hop < 4; hop++) {
    await check(url);
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
    let res;
    try { res = await fetchImpl(url.href, { redirect: "manual", signal: ctl.signal, headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" } }); }
    finally { clearTimeout(t); }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      const next = normalizeUrl(new URL(res.headers.get("location"), url).href);
      if (!next) throw new Error("bad_redirect");
      url = next; continue;
    }
    if (!res.ok) throw new Error(`http_${res.status}`);
    const type = res.headers.get("content-type") || "";
    if (type && !/html|xml/i.test(type)) throw new Error("not_html");
    const reader = res.body.getReader(); const chunks = []; let n = 0;
    for (;;) { const { value, done } = await reader.read(); if (done) break; n += value.length; chunks.push(value); if (n > MAX_BYTES) { try { await reader.cancel(); } catch {} break; } }
    const html = new TextDecoder().decode(Buffer.concat(chunks.map((c) => Buffer.from(c))));
    return { url, html };
  }
  throw new Error("too_many_redirects");
}

const decode = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(+d); } catch { return " "; } })
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return " "; } });

// Plain text of a page plus its structured data, phone links and internal links worth reading.
export function extract(html, baseUrl) {
  const out = { title: "", description: "", jsonld: [], phones: [], emails: [], links: [], text: "" };
  out.title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "").replace(/\s+/g, " ").trim().slice(0, 200);
  out.description = decode((html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i) || html.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i) || [])[1] || "").trim().slice(0, 400);
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { out.jsonld.push(JSON.stringify(JSON.parse(m[1].trim())).slice(0, 3000)); } catch {}
  }
  for (const m of html.matchAll(/href=["']tel:([^"']+)["']/gi)) out.phones.push(decode(m[1]).trim());
  for (const m of html.matchAll(/href=["']mailto:([^"'?]+)/gi)) out.emails.push(decode(m[1]).trim());
  const host = baseUrl.hostname.replace(/^www\./, "");
  const seen = new Set();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(decode(m[1]), baseUrl); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || u.hostname.replace(/^www\./, "") !== host) continue;
    u.hash = ""; u.search = "";
    const label = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().toLowerCase();
    const key = u.pathname.replace(/\/$/, "");
    if (!key || seen.has(key) || /\.(pdf|jpe?g|png|gif|webp|svg|mp4|zip)$/i.test(key)) continue;
    seen.add(key); out.links.push({ href: u.href, label, path: key.toLowerCase() });
  }
  const body = html
    .replace(/<(script|style|noscript|svg|iframe|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/header|\/footer)\b[^>]*>/gi, "\n")
    .replace(/<h[1-6][^>]*>/gi, "\n## ")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<[^>]+>/g, " ");
  out.text = decode(body).split("\n").map((l) => l.replace(/[ \t\f\v]+/g, " ").trim()).filter((l) => l && l !== "-" && l !== "##").join("\n").replace(/\n{3,}/g, "\n\n");
  out.phones = [...new Set(out.phones)].slice(0, 5); out.emails = [...new Set(out.emails)].slice(0, 5);
  return out;
}

const WANT = [/contact|location|find-us|visit/, /hour/, /service|treatment|menu|price|pricing|rates|book|appointment|reserv/, /about|team|faq/];
export function pickSubpages(links, max = 3) {
  const picks = [];
  for (const re of WANT) {
    const hit = links.find((l) => !picks.includes(l) && (re.test(l.path) || re.test(l.label)));
    if (hit) picks.push(hit);
    if (picks.length >= max) break;
  }
  return picks;
}

// Home page plus up to three useful pages, as one block of text (about 14k characters max).
export async function readSite(input, opts = {}) {
  const u = normalizeUrl(input); if (!u) throw new Error("bad_url");
  const home = await fetchPage(u, opts);
  const h = extract(home.html, home.url);
  const subs = pickSubpages(h.links);
  const pages = await Promise.all(subs.map((l) => fetchPage(normalizeUrl(l.href), opts).then((p) => ({ path: l.path || "/", ...extract(p.html, p.url) })).catch(() => null)));
  const parts = [`# ${h.title}\n${h.description}\nURL: ${home.url.href}`];
  if (h.phones.length) parts.push(`Phone links: ${h.phones.join(", ")}`);
  if (h.emails.length) parts.push(`Email links: ${h.emails.join(", ")}`);
  if (h.jsonld.length) parts.push(`Structured data: ${h.jsonld.join("\n").slice(0, 3000)}`);
  parts.push(h.text.slice(0, 6000));
  for (const p of pages.filter(Boolean)) {
    parts.push(`\n# Page ${p.path}: ${p.title}`);
    if (p.phones.length) parts.push(`Phone links: ${p.phones.join(", ")}`);
    parts.push(p.text.slice(0, 2500));
  }
  const text = parts.join("\n").slice(0, 14000);
  return { url: home.url.href, host: home.url.hostname.replace(/^www\./, ""), pages: 1 + pages.filter(Boolean).length, text, words: text.split(/\s+/).length };
}
