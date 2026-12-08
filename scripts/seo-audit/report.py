#!/usr/bin/env python3
"""Build a client-facing AIfy SEO & AI search audit (HTML + PDF) from collect.py output.

Only reports what claude-seo measured. Nothing is estimated or invented; checks
that could not run are listed as "not measured".
Usage: report.py OUT_DIR   (reads OUT_DIR/raw, writes OUT_DIR/report.html and report.pdf)
"""
import collections, datetime, html, json, sys
from pathlib import Path
from urllib.parse import urlparse

OUT = Path(sys.argv[1]); RAW = OUT / "raw"
REPO = Path(__file__).resolve().parents[2]
e = lambda s: html.escape(str(s), quote=True)

def load(name):
    p = RAW / f"{name}.json"
    if not p.exists(): return None
    rec = json.loads(p.read_text())
    return rec.get("data") if rec.get("ok") or isinstance(rec.get("data"), dict) else None

meta = json.loads((RAW / "meta.json").read_text())
site = meta["url"]; domain = urlparse(site).hostname
crawl = load("crawl") or {}; sitemap = load("sitemap") or {}; transport = load("transport") or {}
agentic = load("agentic") or {}; psi = load("pagespeed") or {}; basics = load("http_basics") or {}
pages = []
for f in sorted((RAW / "pages").glob("*.json")):
    d = json.loads(f.read_text()).get("data")
    if isinstance(d, dict) and d.get("facts"): pages.append(d)

# ---- plain-English fixes for the findings claude-seo reports ----
FIX = {
 "title-too-long": "Shorten the title to under 60 characters so Google shows it in full. Put the main service and place first.",
 "title-too-short": "Write a fuller title (30 to 60 characters) naming the service and the area, e.g. \"Emergency plumber in Surrey, BC\".",
 "missing-title": "Add a unique title to the page.",
 "meta-description-too-long": "Trim the description to under 160 characters so it isn't cut off in search results.",
 "meta-description-too-short": "Write a 120 to 160 character description that says what the page offers and why to click.",
 "missing-meta-description": "Add a unique 120 to 160 character description.",
 "missing-h1": "Give the page one main heading (H1) that says what it is about.",
 "multiple-h1": "Keep one main heading (H1) per page; turn the others into subheadings.",
 "heading-level-skip": "Don't skip heading levels (e.g. H1 straight to H3). Use H2 for the next level down.",
 "images-missing-dimensions": "Add width and height to images so the page doesn't jump while it loads.",
 "images-missing-alt": "Describe each meaningful image in its alt text; use empty alt only for decoration.",
 "thin-content": "Expand the page so it fully answers what a visitor came for: services, prices, areas served, FAQs.",
 "links-without-text": "Give every link readable text or a label so people and search engines know where it goes.",
 "missing-canonical": "Add a canonical tag pointing to the page's preferred URL.",
 "noindex": "This page is hidden from Google. Fine for thank-you or error pages; remove it on pages that should rank.",
 "nofollow": "Remove nofollow unless you deliberately don't want search engines to follow this page's links.",
 "wide-dom-node": "Minor: split very long lists or grids into smaller groups to speed up rendering.",
 "title-not-reflected-in-content": "Use the words in the title on the page itself, so the page clearly matches it.",
 "description-not-reflected-in-content": "Make the description match what the page actually says.",
 "hsts-weak": "Ask your host to set Strict-Transport-Security with max-age of at least one year.",
 "hsts-missing": "Turn on HSTS (Strict-Transport-Security) at your host.",
 "csp-missing": "Optional hardening: add a Content-Security-Policy header at your host.",
 "http-no-https-redirect": "Redirect every http:// address to https:// with a single 301.",
 "www-not-consolidated": "Make www and non-www end at the same address with a 301 redirect.",
}
SEV_ORDER = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3, "Info": 4}
WHY_INTENTIONAL = {"noindex", "nofollow", "missing-canonical"}

# ---- aggregate page findings by issue ----
issues = collections.OrderedDict()
checks_run = 0; checks_failed = 0
for p in pages:
    url = p["url"]
    checks_run += p.get("summary", {}).get("checks_run", 0)
    for f in p["findings"]:
        checks_failed += 1
        k = f["id"]
        it = issues.setdefault(k, {"id": k, "severity": f["severity"], "message": f["message"], "pages": [], "evidence": []})
        it["pages"].append(url); it["evidence"].append(f.get("evidence", ""))
for f in transport.get("findings", []):
    issues.setdefault(f["id"], {"id": f["id"], "severity": f.get("severity", "Low"), "message": f.get("message", ""), "pages": ["Whole site"], "evidence": [f.get("evidence", "") or ""]})
summary = crawl.get("summary", {})
def add(id_, sev, msg, urls):
    if urls: issues[id_] = {"id": id_, "severity": sev, "message": msg, "pages": urls, "evidence": []}
add("broken-internal-links", "High", "Links on the site point to pages that don't load.", [str(x.get("url", x)) if isinstance(x, dict) else str(x) for x in summary.get("broken_internal_links", [])])
add("redirect-chains", "Medium", "Some links go through more than one redirect, which slows visitors and wastes crawl budget.", [str(x) for x in summary.get("redirect_chains", [])])
add("orphan-pages", "Medium", "Pages in the sitemap that no other page links to.", [str(x) for x in summary.get("orphan_urls", [])])
FIX.update({"broken-internal-links": "Fix or remove the broken links.", "redirect-chains": "Point links straight at the final URL.",
            "orphan-pages": "Link to these pages from related pages, or drop them from the sitemap."})
ranked = sorted(issues.values(), key=lambda i: (SEV_ORDER.get(i["severity"], 5), -len(i["pages"])))
sev_count = collections.Counter(i["severity"] for i in ranked)

# ---- page speed ----
def psi_block(strategy):
    d = (psi.get("psi") or {}).get(strategy) or {}
    if d.get("error") or not d.get("lighthouse_scores"):
        return None, d.get("error")
    return d, None
speed = {s: psi_block(s) for s in ("mobile", "desktop")}

# ---- headline facts ----
crawled = crawl.get("meta", {}).get("pages_crawled", len(pages))
sm_files = (sitemap.get("expanded") or {}).get("files", [])
sm_urls = sum(f.get("url_count", 0) or 0 for f in sm_files)
tls = transport.get("tls", {}); red = transport.get("redirects", {})
ag_checks = agentic.get("checks", [])
ag_pass = sum(1 for c in ag_checks if c["status"] == "pass"); ag_fail = [c for c in ag_checks if c["status"] in ("fail", "warn")]
passed_pct = round(100 * (checks_run - checks_failed) / checks_run) if checks_run else None

def yes(b): return '<span class="ok">Yes</span>' if b else '<span class="bad">No</span>'
facts = [
  ("Pages checked", f"{len(pages)}" + (f" of {crawled} crawled" if crawled != len(pages) else "")),
  ("On-page checks passed", f"{passed_pct}% of {checks_run:,}" if passed_pct is not None else "not measured"),
  ("Unknown URLs return 404", (yes(basics.get("unknown_url_status") == 404) if basics else "not measured")),
  ("Broken internal links", str(len(summary.get("broken_internal_links", []))) if summary else "not measured"),
  ("Sitemap", (f"valid, {sm_urls} URLs" if sm_files and all(f.get("valid") for f in sm_files) else "missing or invalid") if sitemap else "not measured"),
  ("HTTPS certificate valid", yes(tls.get("verified")) if tls else "not measured"),
  ("http → https in one redirect", yes((red.get("http_to_https") or {}).get("one_hop")) if red else "not measured"),
  ("AI crawlers can read the site", yes(any(c["id"] == "robots-ai-groups" and c["status"] == "pass" for c in ag_checks)) if ag_checks else "not measured"),
  ("Content visible without JavaScript", yes(any(c["id"] == "server-rendered" and c["status"] == "pass" for c in ag_checks)) if ag_checks else "not measured"),
]
for s in ("mobile", "desktop"):
    d, err = speed[s]
    facts.append((f"PageSpeed performance ({s})", f'{d["lighthouse_scores"].get("performance", "?")}/100' if d else "not measured"))

# ---- HTML ----
LOGO = (REPO / "public/assets/aify-logo.svg").read_text() if (REPO / "public/assets/aify-logo.svg").exists() else "AIfy"
today = datetime.date.today().strftime("%B %-d, %Y")
def sev(s): return f'<span class="sev sev-{e(s.lower())}">{e(s)}</span>'
def short(u): return u.replace(site.rstrip("/"), "") or "/"

rows = ""
for i in ranked:
    n = len(i["pages"]); where = ", ".join(e(short(u)) for u in i["pages"][:4]) + (f" and {n-4} more" if n > 4 else "")
    note = " Often intentional, so confirm before changing." if i["id"] in WHY_INTENTIONAL else ""
    rows += f'<tr><td>{sev(i["severity"])}</td><td><b>{e(i["id"].replace("-", " ").capitalize())}</b><br><span class="muted">{e(i["message"])}{note}</span></td><td>{where}</td><td>{e(FIX.get(i["id"], "Review the pages listed and fix the issue described."))}</td></tr>'
if not rows: rows = '<tr><td colspan="4">No issues found by the automated checks.</td></tr>'

speed_html = ""
for s in ("mobile", "desktop"):
    d, err = speed[s]
    if not d:
        speed_html += f'<div class="card"><h3>{s.capitalize()}</h3><p class="muted">Not measured{": " + e(err[:140]) if err else ""}.</p></div>'; continue
    sc = d["lighthouse_scores"]; lm = d.get("lab_metrics", {})
    cells = "".join(f'<div class="score"><b>{e(v)}</b><span>{e(k.replace("-", " ").replace("_", " ").title())}</span></div>' for k, v in sc.items())
    mets = "".join(f'<li>{e(k.replace("_", " "))}: <b>{e(v.get("display", v) if isinstance(v, dict) else v)}</b></li>' for k, v in list(lm.items())[:6])
    opps = "".join(f'<li>{e(o.get("title", ""))}</li>' for o in (d.get("opportunities") or [])[:5])
    speed_html += f'<div class="card"><h3>{s.capitalize()}</h3><div class="scores">{cells}</div><ul class="tight">{mets}</ul>' + (f'<p class="lbl">Biggest opportunities</p><ul class="tight">{opps}</ul>' if opps else "") + "</div>"

ag_rows = "".join(f'<tr><td>{e(c["title"])}</td><td><span class="st st-{e(c["status"])}">{e({"pass":"Pass","info":"Optional","na":"Not needed","fail":"Fix","warn":"Fix"}.get(c["status"], c["status"]))}</span></td><td class="muted">{e((c.get("fix") or "")[:160])}</td></tr>' for c in ag_checks if c["status"] != "na")

page_rows = "".join(
    f'<tr><td>{e(short(p["url"]))}</td><td>{e(p["facts"].get("title_length", ""))}</td><td>{e(p["facts"].get("meta_description_length", ""))}</td><td>{e(p["facts"].get("h1_count", ""))}</td><td>{e(p["facts"].get("word_count", ""))}</td><td>{len(p["findings"])}</td></tr>'
    for p in pages)

priority = [i for i in ranked if i["severity"] in ("Critical", "High", "Medium") and i["id"] not in WHY_INTENTIONAL][:5]
top3 = "".join(f'<li><b>{e(i["id"].replace("-", " ").capitalize())}</b> ({len(i["pages"])} page{"s" if len(i["pages"]) != 1 else ""}): {e(FIX.get(i["id"], i["message"]))}</li>' for i in priority) or "<li>No high-priority issues. Focus on content and reviews to grow visibility.</li>"

doc = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>SEO and AI search audit: {e(domain)}</title>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono&display=swap" rel="stylesheet">
<style>
@page {{ size: A4; margin: 18mm 16mm 20mm; @bottom-left {{ content: "AIfy Solutions · aify.solutions · info@aify.solutions"; font: 8pt Geist, sans-serif; color: #5C5C5C }} @bottom-right {{ content: counter(page) " / " counter(pages); font: 8pt Geist, sans-serif; color: #5C5C5C }} }}
@page :first {{ @bottom-left {{ content: none }} @bottom-right {{ content: none }} }}
body {{ font-family: Geist, sans-serif; color: #0A0A0A; font-size: 10pt; line-height: 1.45; margin: 0 }}
h1 {{ font-size: 34pt; line-height: 1.02; letter-spacing: -0.03em; font-weight: 600; margin: 0 }}
h2 {{ font-size: 17pt; letter-spacing: -0.02em; font-weight: 600; margin: 0 0 8pt; page-break-after: avoid }}
h3 {{ font-size: 11.5pt; margin: 0 0 6pt }}
.cover {{ height: 245mm; display: flex; flex-direction: column; justify-content: space-between; page-break-after: always }}
.logo svg {{ height: 34pt; width: auto }}
.kick, .lbl {{ font-family: 'Geist Mono', monospace; font-size: 8.5pt; color: #5C5C5C; text-transform: uppercase; letter-spacing: .04em }}
.muted {{ color: #5C5C5C }}
section {{ margin: 0 0 18pt }}
.facts {{ display: grid; grid-template-columns: 1fr 1fr; gap: 0 18pt }}
.facts div {{ display: flex; justify-content: space-between; border-bottom: 1px solid #E4E4E1; padding: 5pt 0 }}
.ok {{ color: #137333; font-weight: 600 }} .bad {{ color: #B3261E; font-weight: 600 }}
table {{ width: 100%; border-collapse: collapse; font-size: 8.8pt }}
th {{ text-align: left; font-weight: 500; color: #5C5C5C; border-bottom: 1px solid #0A0A0A; padding: 4pt 6pt 4pt 0 }}
td {{ vertical-align: top; border-bottom: 1px solid #E4E4E1; padding: 6pt 6pt 6pt 0 }}
tr {{ page-break-inside: avoid }}
.sev {{ font-size: 7.5pt; font-weight: 600; padding: 2pt 6pt; border-radius: 99pt; white-space: nowrap }}
.sev-critical {{ background: #FCE8E6; color: #B3261E }} .sev-high {{ background: #FEEFE3; color: #B54708 }}
.sev-medium {{ background: #FEF7E0; color: #8A6100 }} .sev-low, .sev-info {{ background: #F1F3F4; color: #5C5C5C }}
.st {{ font-size: 8pt; font-weight: 600 }} .st-pass {{ color: #137333 }} .st-info {{ color: #5C5C5C }} .st-fail, .st-warn {{ color: #B3261E }}
.cards {{ display: grid; grid-template-columns: 1fr 1fr; gap: 10pt }}
.card {{ background: #F5F5F3; border-radius: 10pt; padding: 12pt }}
.scores {{ display: flex; gap: 10pt; margin-bottom: 6pt }} .score b {{ display: block; font-size: 16pt }} .score span {{ font-size: 7.5pt; color: #5C5C5C }}
.tight {{ margin: 4pt 0; padding-left: 14pt }}
.callout {{ background: #0A0A0A; color: #fff; border-radius: 12pt; padding: 16pt 18pt }}
.callout li {{ margin: 4pt 0 }}
.blue {{ color: #1F5BFF }}
.pb {{ page-break-before: always }}
</style></head><body>
<div class="cover">
  <div class="logo">{LOGO}</div>
  <div>
    <p class="kick">SEO and AI search audit</p>
    <h1>{e(domain)}</h1>
    <p class="muted" style="font-size:12pt;margin-top:10pt">How Google and AI assistants see your website today, and what to fix first.</p>
  </div>
  <div class="muted">Prepared by AIfy Solutions · {e(today)}<br>aify.solutions · info@aify.solutions</div>
</div>

<section>
  <h2>At a glance</h2>
  <div class="facts">{"".join(f"<div><span>{e(k)}</span><b>{v}</b></div>" for k, v in facts)}</div>
  <p class="muted" style="margin-top:8pt">Issues found: {sev_count.get("Critical",0)} critical, {sev_count.get("High",0)} high, {sev_count.get("Medium",0)} medium, {sev_count.get("Low",0)} low.</p>
</section>

<section class="callout">
  <p class="kick" style="color:#9A9AA0">Fix these first</p>
  <ol>{top3}</ol>
</section>

<section class="pb">
  <h2>All issues, most important first</h2>
  <table><tr><th style="width:12%">Priority</th><th style="width:38%">Issue</th><th style="width:22%">Where</th><th>How to fix</th></tr>{rows}</table>
</section>

<section>
  <h2>Page speed</h2>
  <div class="cards">{speed_html}</div>
</section>

<section>
  <h2>AI search readiness</h2>
  <p class="muted">Can ChatGPT, Perplexity, Gemini and Google's AI features reach and read the site?</p>
  <table><tr><th style="width:40%">Check</th><th style="width:12%">Result</th><th>Note</th></tr>{ag_rows}</table>
</section>

<section class="pb">
  <h2>Page by page</h2>
  <table><tr><th>Page</th><th>Title length</th><th>Description length</th><th>H1s</th><th>Words</th><th>Issues</th></tr>{page_rows}</table>
</section>

<section>
  <h2>How this audit was done</h2>
  <p class="muted">Automated checks from claude-seo {e(meta.get("claude_seo") or "")}, run by AIfy Solutions on {e(meta.get("collected_at","")[:10])}: a crawl of up to {e(len(meta.get("pages",[])))} pages, on-page checks for each, the sitemap, HTTPS and security headers, AI crawler access, and Google PageSpeed Insights where available. Not covered here: rankings, backlinks, Google Business Profile and reviews. AIfy reviews these on a call.</p>
  <p><b>Want help fixing these?</b> Book a 15-minute call at <span class="blue">aify.solutions/contact</span> or email info@aify.solutions.</p>
</section>
</body></html>"""
(OUT / "report.html").write_text(doc)
try:
    from weasyprint import HTML
    HTML(string=doc, base_url=str(OUT)).write_pdf(OUT / "report.pdf")
    print("report.pdf written")
except Exception as ex:  # HTML still useful if PDF fails
    print(f"PDF not written: {ex}")
print(f"{len(ranked)} issues, {len(pages)} pages")
