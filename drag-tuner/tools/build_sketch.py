#!/usr/bin/env python3
"""Pack the control-box files into dist/TopDawgBox.zip, an Arduino sketch folder."""
import io, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dist/TopDawgBox.zip"

args = [a for a in sys.argv[1:] if a != "--check"]
buf = io.BytesIO()
with zipfile.ZipFile(buf, "w") as z:
    for f in sorted((ROOT / a for a in args), key=lambda p: p.name):
        z.writestr(zipfile.ZipInfo(f"TopDawgBox/{f.name}", (2026, 1, 1, 0, 0, 0)), f.read_bytes())  # stored, fixed date: same input, same file
if "--check" in sys.argv:
    if not OUT.exists() or OUT.read_bytes() != buf.getvalue(): sys.exit("dist/TopDawgBox.zip is out of date: run make")
else: OUT.write_bytes(buf.getvalue())
print(f"dist/TopDawgBox.zip: {len(args)} files")
