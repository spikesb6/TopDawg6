# make          build the PC program and the dashboard
# make test     run every check
# make teensy   build the control box's program, TopDawgBox.hex (see docs/CONTROL-BOX.md)
CC      = cc
CLANG  ?= clang
WARN    = -std=c99 -Wall -Wextra -Werror
INC     = -Icore -Isim -Ibridge -Iports/mcu
CORE    = core/td.c core/td_can.c
SHARED  = $(CORE) sim/td_sim.c bridge/td_bridge.c
HEADERS = $(wildcard core/*.h sim/*.h bridge/*.h ports/mcu/*.h ports/teensy41/*.h)
ARM     = --target=thumbv7em-none-eabihf -mcpu=cortex-m7 -ffreestanding -Os

BOX     = ports/mcu/box.c ports/mcu/hal.h ports/mcu/car.h $(CORE) core/td.h core/td_can.h $(wildcard ports/teensy41/*)

all: build/topdawg dist/index.html dist/TopDawgBox.zip

build/topdawg: daemon/topdawg.c $(SHARED) $(HEADERS)
	@mkdir -p build
	$(CC) -O2 $(WARN) $(INC) daemon/topdawg.c $(SHARED) -o $@

build/core.wasm: bridge/wasm.c $(SHARED) $(HEADERS)
	@mkdir -p build
	$(CLANG) --target=wasm32 -O2 $(WARN) $(INC) -nostdlib -ffreestanding -fno-builtin -Wl,--no-entry -Wl,--strip-all bridge/wasm.c $(SHARED) -o $@

harness/build/harness.json: harness/harness.json tools/harness.py
	python3 tools/harness.py

dist/index.html: dashboard/index.html dashboard/app.js dashboard/style.css build/core.wasm harness/build/harness.json tools/build_dashboard.py
	python3 tools/build_dashboard.py

# The same files as one Arduino sketch folder, for people who do not use make.
dist/TopDawgBox.zip: $(BOX) tools/build_sketch.py
	python3 tools/build_sketch.py $(BOX)

# The whole control-box program with the Arm compiler. TEENSY points at copies of
# github.com/PaulStoffregen/cores and github.com/tonton81/FlexCAN_T4.
teensy: $(BOX)
	python3 tools/build_teensy.py $(TEENSY)

# The board-independent part, compiled for a Cortex-M7.
arm: $(CORE) ports/mcu/box.c $(HEADERS)
	@mkdir -p build
	for f in $(CORE) ports/mcu/box.c; do $(CLANG) $(ARM) $(WARN) $(INC) -c $$f -o build/arm_$$(basename $$f .c).o || exit 1; done

build/test: tests/test.c $(SHARED) $(HEADERS)
	@mkdir -p build
	$(CC) -O1 -g -fsanitize=address,undefined -fno-sanitize-recover $(WARN) $(INC) tests/test.c $(SHARED) -lm -o $@

FIRMWARE = tests/test_firmware.c $(CORE) sim/td_sim.c
build/test_firmware: $(FIRMWARE) ports/mcu/box.c $(HEADERS)
	@mkdir -p build
	$(CC) -O1 -g -fsanitize=address,undefined -fno-sanitize-recover $(WARN) $(INC) $(FIRMWARE) -lm -o $@
build/test_firmware_can: $(FIRMWARE) ports/mcu/box.c maps/megasquirt-dash.map tools/map_to_c.py $(HEADERS)
	@mkdir -p build
	python3 tools/map_to_c.py maps/megasquirt-dash.map > build/ecu_map.h
	$(CC) -O1 -g -fsanitize=address,undefined -fno-sanitize-recover $(WARN) $(INC) -include build/ecu_map.h $(FIRMWARE) -lm -o $@

test: build/test build/test_firmware build/test_firmware_can build/topdawg arm
	./build/test
	./build/test_firmware
	./build/test_firmware_can
	python3 tools/build_sketch.py --check $(BOX)
	python3 tools/harness.py --check
	python3 tests/test_daemon.py

clean:
	rm -rf build
.PHONY: all arm teensy test clean
