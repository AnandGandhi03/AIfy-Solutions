#!/usr/bin/env python3
"""Rebuild public/sitemap.xml. Run from the repo root before committing page changes.

lastmod is each page's real last edit: the date of the last git commit that touched the
file, or today if the file has uncommitted changes. Pages use no trailing slash; blog
paths use one. These URLs must match each page's canonical tag (the script checks).
"""
import datetime, pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
BASE = "https://aify.solutions"
SKIP = {"404.html", "__forms.html", "thanks.html", "case-studies.html"}  # not for indexing

def url_for(rel):
    if rel == "index.html": return BASE + "/"
    if rel.endswith("/index.html"): return f"{BASE}/{rel[:-len('index.html')]}"
    return f"{BASE}/{rel[:-len('.html')]}"

def lastmod(path):
    rel = str(path.relative_to(ROOT))
    if subprocess.run(["git", "status", "--porcelain", "--", rel], cwd=ROOT, capture_output=True, text=True).stdout.strip():
        return datetime.date.today().isoformat()
    d = subprocess.run(["git", "log", "-1", "--format=%cs", "--", rel], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    return d or None

pages, errors = [], []
for path in sorted(PUB.rglob("*.html")):
    rel = str(path.relative_to(PUB))
    if rel in SKIP: continue
    html = path.read_text()
    if re.search(r'<meta name="robots" content="[^"]*noindex', html): continue
    loc = url_for(rel)
    canon = re.search(r'<link rel="canonical" href="([^"]+)"', html)
    if not canon or canon.group(1) != loc: errors.append(f"{rel}: canonical {canon.group(1) if canon else None} != {loc}")
    pages.append((loc, lastmod(path)))
if errors: sys.exit("Canonical mismatch:\n" + "\n".join(errors))

order = lambda u: (u[0] != BASE + "/", "/blog/" in u[0], u[0] in (BASE + "/privacy", BASE + "/terms"), u[0])
out = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for loc, lm in sorted(pages, key=order):
    out.append(f"<url><loc>{loc}</loc>" + (f"<lastmod>{lm}</lastmod>" if lm else "") + "</url>")
out.append("</urlset>")
(PUB / "sitemap.xml").write_text("\n".join(out) + "\n")
print(f"{len(pages)} URLs written to public/sitemap.xml")
