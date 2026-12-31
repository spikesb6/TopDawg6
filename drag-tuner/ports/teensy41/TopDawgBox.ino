/* TopDawg control box for the Teensy 4.1.
 * Edit car.h for your car, choose Teensy 4.1 as the board, and upload. */
#include "hal.h"

#define BENCH_TEST 0  /* 1 = check the wiring over USB, with the engine off */

void bench_setup();
void bench_loop();

void setup() {
#if BENCH_TEST
  bench_setup();
#else
  box_setup();
#endif
}
void loop() {
#if BENCH_TEST
  bench_loop();
#else
  box_loop();
#endif
}
