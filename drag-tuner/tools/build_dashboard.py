#!/usr/bin/env python3
"""Join the dashboard's parts into dist/index.html: one file, no internet needed."""
import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "dashboard"
b64 = lambda p: base64.b64encode(p.read_bytes()).decode()
safe = lambda s: s.replace("</", "<\\/")

page = (D / "index.html").read_text()
parts = {
    "/*FONT*/": f"@font-face{{font-family:Saira;src:url(data:font/woff2;base64,{b64(D / 'font/saira.woff2')}) format('woff2');font-weight:100 900}}",
    "/*STYLE*/": (D / "style.css").read_text(),
    "/*DATA*/": f"const WASM={json.dumps(b64(ROOT / 'build/core.wasm'))};\nconst HARNESS={safe((ROOT / 'harness/build/harness.json').read_text().strip())};\n"
                f"const CSV={safe(json.dumps((ROOT / 'harness/build/wire-list.csv').read_text()))};",
    "/*APP*/": (D / "app.js").read_text(),
}
for mark, text in parts.items():
    assert page.count(mark) == 1, mark
    page = page.replace(mark, text)
(ROOT / "dist").mkdir(exist_ok=True)
(ROOT / "dist/index.html").write_text(page)
print(f"dist/index.html: {len(page) // 1024} KB")
