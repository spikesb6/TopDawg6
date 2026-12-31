# TopDawg Track Tuner

An on-board tuner for drag cars. It corrects fuel, timing, boost and nitrous during the run, shows live readings, and
records every change it makes and why.

**Try it:** open `dist/index.html` in any browser. It runs a demo car on the real control code, with no install and no internet.

> **Status: design and bench software.** Tested on simulated and recorded data only. No control box has been built and
> nothing here has run on an engine. For race vehicles on a closed track.

## How it works

```
 sensors ──► control box ──► boost and nitrous solenoids
               │  ▲   └────► small fuel and timing trims ──► the engine's own ECU ──► injectors, coils
           CAN │  │ tune changes, only while disarmed
               ▼  │
             in-car display (this dashboard)
```

The ECU keeps firing the engine. The tuner sends it small trims with hard limits, so it fits any car whose ECU has a
spare 0–5 V input or can read CAN. If the box dies, the trims read as "no change".

| Mode | What it does |
|---|---|
| 0 Log only | Records and warns. Touches nothing. New boxes and the supplied tunes start here. |
| 1 Timed curves | Plays boost, timing and nitrous against the clock. Sensors are used only for engine protection. |
| 2 Live correction | Adds fuel when lean, pulls timing and boost on wheelspin, holds target boost. |

**Check your class rules.** NHRA nitro classes, for one, allow driveshaft and wheel-speed sensors for logging only, and forbid
automatic adjustment for tire slip ([report](https://competitionplus.com/a-tsunami-of-questionable-actions-thundering-towards-nhra/),
[2026 rulebook](https://www.nhraracer.com/Files/Tech/2026_NHRA_Rulebook.pdf)). Ask tech before using mode 1 or 2.

### Rules the control code keeps

- It never adds timing, and fuel, timing and boost can never pass the limits in the tune.
- Adding fuel is fast. Removing it is three times slower and has a smaller limit.
- A lost sensor only removes the control that needs it. Losing engine speed or throttle hands everything back.
- Low oil or fuel pressure, lean under load, over-boost and over-speed cut boost and nitrous, keep any added fuel, and ask
  the ECU to stop the engine. This stays on until the car is disarmed.
- Nitrous needs every condition true on every pass (200 times a second), plus the arm switch in hardware.
- The tune is locked from arming to disarming.

## What is here

| Folder | Contents |
|---|---|
| `core/` | The control code. Plain C, no libraries, about 10 KB on a Cortex-M7. |
| `ports/mcu/` | Control-box firmware. `car.h` holds your car's sensor settings, and `hal.h` lists what a board must provide. |
| `ports/teensy41/` | The code for the recommended board, a Teensy 4.1. See the [control box guide](docs/CONTROL-BOX.md). |
| `daemon/` | `topdawg`, the Linux program for the in-car display and the bench. |
| `dashboard/`, `dist/` | The dashboard source, and the one-file build. |
| `harness/` | `harness.json` is the source. `build/` has the [pinout](harness/build/PINOUT.md) and [wire list](harness/build/wire-list.csv). |
| `maps/` | One small text file per ECU, for reading its CAN messages. The PC program reads them; `tools/map_to_c.py` turns one into code for the box. |
| `profiles/` | Three example tunes, log only. |
| `sim/`, `tests/` | The demo car and the checks. |

## Build and run

Needs a C compiler, clang with wasm-ld, and Python 3.

```sh
make          # build/topdawg and dist/index.html
make test     # every check
./build/topdawg --sim slick                      # demo car at http://127.0.0.1:8080
./build/topdawg --can can0 --monitor             # in-car display for the control box
./build/topdawg --can can0 --map maps/mine.map   # bench: this computer runs the control code
./build/topdawg --replay log.txt --map maps/mine.map
```

Set the CAN port up first: `sudo ip link set can0 up type can bitrate 500000`.
By default only the same computer can open the dashboard. To view it from a phone, add `--bind 0.0.0.0`; add `--pin` as
well to allow changes from there. The link is not encrypted, so use it on the car's own Wi-Fi, and switch the Wi-Fi off
for the run if your class bans sending data from the car.

## Harness

Edit `harness/harness.json`, then run `python3 tools/harness.py`. It refuses a design with a fuse too big for its wire, too much
voltage loss, a wire that does not fit its contact, a shared or missing pin, sensor ground tied to power ground, a long CAN
stub, or a firmware pin that is not wired. Lengths and currents are for a typical door car: measure yours and use your parts'
data sheets. Confirm connector part numbers and keying with your supplier before ordering.

## Still to do before a car

1. Build the carrier board in [docs/CONTROL-BOX.md](docs/CONTROL-BOX.md), after checking its parts against their data sheets.
2. Set your sensors and wheel size in `ports/mcu/car.h`, and load the program.
3. Pass the bench test in that guide, including the watchdog step.
4. Check the MegaSquirt map, or write one for your ECU.
5. Follow the first-time steps on the dashboard's Install page, starting on the bench.
