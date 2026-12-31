#!/usr/bin/env python3
"""Build build/teensy/TopDawgBox.hex without the Arduino program.

  python3 tools/build_teensy.py FOLDER [--bench]

FOLDER holds copies of github.com/PaulStoffregen/cores (as cores) and
github.com/tonton81/FlexCAN_T4 (as flexcan). --bench builds the bench test.
"""
import subprocess, sys, zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CPU = "-mcpu=cortex-m7 -mfloat-abi=hard -mfpu=fpv5-d16 -mthumb".split()
DEFS = "-DF_CPU=600000000 -DUSB_SERIAL -DLAYOUT_US_ENGLISH -D__IMXRT1062__ -DARDUINO=10813 -DTEENSYDUINO=159 -DARDUINO_TEENSY41".split()
CXX = "-std=gnu++17 -fno-exceptions -fpermissive -fno-rtti -fno-threadsafe-statics -felide-constructors -Wno-error=narrowing -Wno-volatile".split()

bench = "--bench" in sys.argv
where = [a for a in sys.argv[1:] if a != "--bench"]
if len(where) != 1: sys.exit(__doc__)
core, can = Path(where[0]).resolve() / "cores/teensy4", Path(where[0]).resolve() / "flexcan"
out = ROOT / ("build/teensy-bench" if bench else "build/teensy")
sketch = out / "TopDawgBox"
(out / "o").mkdir(parents=True, exist_ok=True)
zipfile.ZipFile(ROOT / "dist/TopDawgBox.zip").extractall(out)

ino = (sketch / "TopDawgBox.ino").read_text()
if bench:
    assert "#define BENCH_TEST 0" in ino
    ino = ino.replace("#define BENCH_TEST 0", "#define BENCH_TEST 1")
(sketch / "TopDawgBox.ino.cpp").write_text("#include <Arduino.h>\n" + ino)


def compile_one(src):
    ours = src.parent == sketch
    obj = out / "o" / (("" if ours else "core_") + src.name + ".o")
    warn = ["-Wall", "-Wextra", "-Werror"] if ours else ["-w"]
    lang = [] if src.suffix == ".S" else ["-std=gnu11"] if src.suffix == ".c" else CXX
    cmd = ["arm-none-eabi-gcc" if src.suffix == ".c" else "arm-none-eabi-g++", *CPU, *DEFS, "-O2", "-ffunction-sections", "-fdata-sections",
           *lang, *(["-x", "assembler-with-cpp"] if src.suffix == ".S" else []), *warn, f"-I{sketch}", f"-isystem{core}", f"-isystem{can}", "-c", str(src), "-o", str(obj)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    return obj, r.returncode, r.stderr


sources = [f for d in (sketch, core) for f in sorted(d.iterdir()) if f.suffix in (".c", ".cpp", ".S")]
with ThreadPoolExecutor(4) as pool: done = list(pool.map(compile_one, sources))
for _, code, err in done:
    if err: print(err)
if any(code for _, code, _ in done): sys.exit("did not compile")
elf = out / "TopDawgBox.elf"
subprocess.run(["arm-none-eabi-g++", *CPU, "-O2", "-Wl,--gc-sections,--relax", f"-T{core / 'imxrt1062_t41.ld'}", "-o", str(elf), *(str(o) for o, _, _ in done), "-lm"], check=True)
subprocess.run(["arm-none-eabi-objcopy", "-O", "ihex", "-R", ".eeprom", str(elf), str(elf.with_suffix(".hex"))], check=True)
subprocess.run(["arm-none-eabi-size", str(elf)], check=True)
print(elf.with_suffix(".hex"))
