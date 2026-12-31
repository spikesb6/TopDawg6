#!/usr/bin/env python3
"""Turn a CAN map file into the CAR_ECU_MAP rows for ports/mcu/car.h."""
import sys


def rows(text):
    out = []
    for n, line in enumerate(text.splitlines(), 1):
        f = line.split("#")[0].split()
        if not f: continue
        if len(f) != 8 or f[4] not in ("be", "le") or f[5] not in ("u", "s"): raise SystemExit(f"problem on line {n}")
        flag = lambda b: "true" if b else "false"
        out.append(f"{{{int(f[0], 0):#x}, TD_CH_{f[1]}, {int(f[2])}, {int(f[3])}, {flag(f[4] == 'le')}, {flag(f[5] == 's')}, {float(f[6])!r}f, {float(f[7])!r}f}},")
    return out


if __name__ == "__main__":
    print("#define CAR_ECU_MAP \\\n  " + " \\\n  ".join(rows(open(sys.argv[1]).read())))
