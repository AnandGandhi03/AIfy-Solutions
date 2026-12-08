#!/usr/bin/env python3
"""Collect claude-seo checks for one site into a folder of JSON files.

Runs only claude-seo's deterministic scripts (no AI calls, no paid APIs).
Each step is independent: a failed step is recorded and the rest still run.
Usage: collect.py https://example.com OUT_DIR [--max-pages 40]
"""
import argparse, json, os, subprocess, sys, time
from pathlib import Path

CS = os.path.expanduser("~/.claude/skills/seo/scripts/claude-seo")

def run(name, args, out, timeout=600):
    t = time.time()
    try:
        p = subprocess.run([CS, "run", *args], capture_output=True, text=True, timeout=timeout)
        txt = p.stdout.strip()
        try:
            data = json.loads(txt)
        except json.JSONDecodeError:
            data = {"_raw": txt[-20000:]}
        rec = {"ok": p.returncode == 0, "code": p.returncode, "stderr": p.stderr[-4000:], "data": data}
    except subprocess.TimeoutExpired:
        rec = {"ok": False, "code": None, "stderr": f"timed out after {timeout}s", "data": None}
    rec["seconds"] = round(time.time() - t, 1)
    (out / f"{name}.json").write_text(json.dumps(rec, indent=1))
    print(f"{name}: ok={rec['ok']} in {rec['seconds']}s", flush=True)
    return rec

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("url"); ap.add_argument("out"); ap.add_argument("--max-pages", type=int, default=40)
    a = ap.parse_args()
    out = Path(a.out); (out / "pages").mkdir(parents=True, exist_ok=True)
    url = a.url.rstrip("/") + "/"
    crawl = run("crawl", ["crawl_site.py", url, "--max-pages", str(a.max_pages), "--json"], out, 900)
    run("sitemap", ["sitemap_discovery.py", url, "--expand", "--json"], out)
    run("transport", ["transport_check.py", url], out)
    run("agentic", ["agentic_check.py", url, "--json"], out)
    run("pagespeed", ["pagespeed_check.py", url, "--strategy", "both", "--psi-only", "--json"], out, 300)
    pages = []
    d = crawl.get("data") or {}
    for p in d.get("pages", []) if isinstance(d, dict) else []:
        u = p.get("url") if isinstance(p, dict) else p
        st = p.get("status") if isinstance(p, dict) else None
        if u and (st in (None, 200)) and u not in pages: pages.append(u)
    if not pages: pages = [url]
    for i, u in enumerate(pages[: a.max_pages]):
        run(f"pages/{i:03d}", ["page_checks.py", "--url", u, "--json"], out, 120)
    (out / "meta.json").write_text(json.dumps({"url": url, "pages": pages[: a.max_pages],
        "collected_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "claude_seo": os.environ.get("CLAUDE_SEO_TAG", "")}, indent=1))

if __name__ == "__main__":
    main()
