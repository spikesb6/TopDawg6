# make          build the PC program and the dashboard
# make test     run every check
CC      = cc
CLANG  ?= clang
WARN    = -std=c99 -Wall -Wextra -Werror
INC     = -Icore -Isim -Ibridge
CORE    = core/td.c core/td_can.c
SHARED  = $(CORE) sim/td_sim.c bridge/td_bridge.c
HEADERS = $(wildcard core/*.h sim/*.h bridge/*.h ports/mcu/*.h)
ARM     = --target=thumbv7em-none-eabihf -mcpu=cortex-m7 -ffreestanding -Os

all: build/topdawg dist/index.html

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

# The control-box code, compiled for a Cortex-M7 (hal.c is per board).
arm: $(CORE) ports/mcu/main.c $(HEADERS)
	@mkdir -p build
	for f in $(CORE) ports/mcu/main.c; do $(CLANG) $(ARM) $(WARN) $(INC) -c $$f -o build/arm_$$(basename $$f .c).o || exit 1; done

build/test: tests/test.c $(SHARED) $(HEADERS)
	@mkdir -p build
	$(CC) -O1 -g -fsanitize=address,undefined -fno-sanitize-recover $(WARN) $(INC) tests/test.c $(SHARED) -lm -o $@

test: build/test build/topdawg arm
	./build/test
	python3 tools/harness.py --check
	python3 tests/test_daemon.py

clean:
	rm -rf build
.PHONY: all arm test clean
