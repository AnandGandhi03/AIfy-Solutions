#!/usr/bin/env python3
"""Placeholder: the branded report is built from real collected data next."""
import json, sys
from pathlib import Path
out = Path(sys.argv[1]); raw = out / "raw"
summary = {f.stem: {"ok": json.loads(f.read_text()).get("ok")} for f in raw.glob("*.json") if f.name != "meta.json"}
(out / "summary.json").write_text(json.dumps(summary, indent=1))
print(summary)
