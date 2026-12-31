#!/usr/bin/env python3
"""Check harness/harness.json, then write the files people build from.

  python3 tools/harness.py          check, then write harness/build/
  python3 tools/harness.py --check  check, and fail if harness/build/ is out of date
"""
import csv, io, json, re, sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OHM_PER_FT = {6: .000395, 8: .000628, 10: .000999, 12: .001588, 14: .002525, 16: .004016, 18: .006385, 20: .01015, 22: .01614}
# Working limits in amps for bundled wire in a hot engine bay - deliberately below catalog figures.
WIRE_AMPS = {6: 80, 8: 60, 10: 40, 12: 30, 14: 20, 16: 15, 18: 10, 20: 7.5, 22: 5}
SERIES = {"DT": {"awg": (16, 20), "amps": 13}, "DTM": {"awg": (20, 22), "amps": 7.5}}
MAX_DROP = {"power": .36, "ground": .36, "output": .36, "supply": .36, "ref5": .025, "return": .025}


def check(h):
    bad = []
    parts, boxes, fuses, wires = h["parts"], h["connectors"], h["fuses"], h["wires"]
    ends, load = Counter(), defaultdict(float)

    def pin_ok(ref, wid):
        dev, _, pin = ref.partition(".")
        if dev in boxes:
            p = boxes[dev]["pins"].get(pin)
            if not p: bad.append(f"{wid}: {ref} does not exist")
            elif p.get("spare"): bad.append(f"{wid}: {ref} is marked spare")
        elif dev not in parts or pin not in parts[dev]["pins"]: bad.append(f"{wid}: {ref} does not exist")

    if len({w["id"] for w in wires}) != len(wires): bad.append("wire numbers repeat")
    for w in wires:
        wid, awg = w["id"], w["awg"]
        for ref in (w["from"], w["to"]):
            pin_ok(ref, wid)
            ends[ref] += 1
            dev = ref.split(".")[0]
            if dev in boxes:
                s = SERIES[boxes[dev]["series"]]
                if not s["awg"][0] <= awg <= s["awg"][1]: bad.append(f"{wid}: {awg} AWG does not fit a {boxes[dev]['series']} contact at {ref}")
                if w["amps"] > s["amps"]: bad.append(f"{wid}: {w['amps']} A is too much for {ref}")
        if w["amps"] > WIRE_AMPS[awg]: bad.append(f"{wid}: {w['amps']} A is too much for {awg} AWG")
        if w["kind"] == "power" and "fuse" not in w: bad.append(f"{wid}: power wire with no fuse")
        if "fuse" in w and fuses[w["fuse"]]["amps"] > WIRE_AMPS[awg]:
            bad.append(f"{wid}: the {fuses[w['fuse']]['amps']} A fuse {w['fuse']} would not protect {awg} AWG")
        drop = w["amps"] * w["ft"] * OHM_PER_FT[awg]
        if drop > MAX_DROP.get(w["kind"], 9): bad.append(f"{wid}: loses {drop:.3f} V")
        if w["from"].startswith("FB.F"): load[w["from"][3:]] += w["amps"]
        if w["kind"] in ("ref5", "return") and "GS" in (w["from"][:2], w["to"][:2]): bad.append(f"{wid}: sensor ground tied to power ground")
    for f, a in load.items():
        if a > fuses[f]["amps"] * .8: bad.append(f"fuse {f} carries {a} A, over 80% of its rating")
    for j, c in boxes.items():
        for n, p in c["pins"].items():
            if ends[f"{j}.{n}"] != (0 if p.get("spare") else 1): bad.append(f"{j}.{n} has {ends[f'{j}.{n}']} wires")
    for d, p in parts.items():
        for n in p["pins"]:
            k = ends[f"{d}.{n}"]
            if (k < 2) if p.get("multi") else (k != 1): bad.append(f"{d}.{n} has {k} wires")
    if len({(c["series"], c["plug"][-1]) for c in boxes.values()}) != len(boxes): bad.append("two box connectors could be swapped")

    can = [w for w in wires if w["kind"].startswith("can")]
    if len(h["can"]["terminators"]) != 2: bad.append("CAN needs exactly two terminators")
    for w in can:
        if w["kind"] == "can-stub" and w["ft"] > h["can"]["max_stub_ft"]: bad.append(f"{w['id']}: CAN stub too long")
    if Counter((w["ft"], w["kind"]) for w in can if w["color"] == "YEL") != Counter((w["ft"], w["kind"]) for w in can if w["color"] == "GRN"):
        bad.append("CAN high and low lengths differ")

    # Every input and output the firmware uses must be on a pin, once.
    hal = set(re.findall(r"\b(?:AIN|FIN|DIN|PWM|OUT|DAC)_[A-Z0-9_]+\b", (ROOT / "ports/mcu/hal.h").read_text()))
    hal = {x for x in hal if not x.endswith("_COUNT")}
    used = Counter(p["hal"] for c in boxes.values() for p in c["pins"].values() if "hal" in p)
    for x in hal - set(used): bad.append(f"firmware pin {x} is not in the harness")
    for x in set(used) - hal: bad.append(f"harness pin {x} is not in the firmware")
    bad += [f"firmware pin {x} is wired twice" for x, n in used.items() if n > 1]
    return bad + check_board(hal, (ROOT / "ports/teensy41/pins.h").read_text())


def check_board(hal, text):
    """Every signal has its own pin on the Teensy."""
    pins = dict(re.findall(r"#define PIN_(\w+) (\d+)", text))
    bad = [f"{x} has no Teensy pin" for x in sorted(hal - set(pins))]
    bad += [f"Teensy pin {n} is used {k} times" for n, k in Counter(pins.values()).items() if k > 1]
    return bad


def where(h, ref):
    dev, _, pin = ref.partition(".")
    if dev in h["connectors"]: return f"Box {dev} pin {pin}"
    p = h["parts"][dev]
    return p["name"] if len(p["pins"]) == 1 else f"{p['name']}, {pin}"


def build(h):
    out = {"harness.json": json.dumps(h, ensure_ascii=False, separators=(",", ":")) + "\n"}
    s = io.StringIO()
    c = csv.writer(s, lineterminator="\n")
    c.writerow(["Wire", "From", "To", "Color", "AWG", "Length ft", "Cut length ft", "Amps", "Fuse", "Kind", "Volts lost", "Note"])
    for w in h["wires"]:
        cut = round(w["ft"] * 1.1 + .5, 1)  # 10% for routing, 6 in for stripping and one repair
        c.writerow([w["id"], where(h, w["from"]), where(h, w["to"]), w["color"], w["awg"], w["ft"], cut, w["amps"], w.get("fuse", ""),
                    w["kind"], f"{w['amps'] * w['ft'] * OHM_PER_FT[w['awg']]:.3f}", w.get("note", "")])
    out["wire-list.csv"] = s.getvalue()

    md = ["# Pinout and materials", "", "Made by `tools/harness.py` from `harness/harness.json`. Do not edit.", ""]
    at = {e: (w, w["to"] if e == w["from"] else w["from"]) for w in h["wires"] for e in (w["from"], w["to"]) if e.split(".")[0] in h["connectors"]}
    for j, con in h["connectors"].items():
        md += [f"## {j}: {con['title'].lower()}", "", f"Box side {con['box']}, harness plug {con['plug']}, wedge {con['wedge']}.", "",
               "| Pin | Signal | Detail | Wire | Color | AWG | Goes to |", "|---|---|---|---|---|---|---|"]
        for n, p in con["pins"].items():
            w, other = at.get(f"{j}.{n}", (None, None))
            md.append(f"| {n} | {p['name']} | {p['use']} | " + (f"{w['id']} | {w['color']} | {w['awg']} | {where(h, other)} |" if w else "– | – | – | – |"))
        md.append("")
    md += ["## Fuses", "", "| Fuse | Amps | Feeds |", "|---|---|---|"] + [f"| {k} | {f['amps']} | {f['name']} |" for k, f in h["fuses"].items()]
    feet = defaultdict(float)
    for w in h["wires"]:
        if w["color"] != "BARE": feet[(w["awg"], w["color"])] += w["ft"] * 1.1 + .5
    md += ["", "## Wire to buy", "", "| AWG | Color | Feet |", "|---|---|---|"] + [f"| {a} | {c} | {f:.0f} |" for (a, c), f in sorted(feet.items())]
    out["PINOUT.md"] = "\n".join(md) + "\n"
    return out


def main():
    h = json.loads((ROOT / "harness/harness.json").read_text())
    bad = check(h)
    if bad:
        print("harness: problems found\n  " + "\n  ".join(bad))
        return 1
    folder = ROOT / "harness/build"
    files = build(h)
    if "--check" in sys.argv:
        stale = [n for n, t in files.items() if not (folder / n).exists() or (folder / n).read_text() != t]
        if stale:
            print("harness: out of date, run tools/harness.py:", ", ".join(stale))
            return 1
    else:
        folder.mkdir(exist_ok=True)
        for n, t in files.items(): (folder / n).write_text(t)
    print(f"harness: {len(h['wires'])} wires checked, no problems")
    return 0


if __name__ == "__main__":
    sys.exit(main())
