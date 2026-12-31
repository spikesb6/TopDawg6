/* Bench test: shows every input as the box sees it and works one output at a
 * time, over USB. Set BENCH_TEST to 1 in TopDawgBox.ino. Never in the car:
 * the control loop does not run. */
#include <Arduino.h>
#include "hal.h"
#include "pins.h"

static bool by_watchdog;
static uint32_t off_at, print_at;

static void all_off() {
  hal_pwm(PWM_BOOST, 0); hal_pwm(PWM_N2O, 0);
  for (int i = 0; i < OUT_COUNT; i++) hal_output((hal_out_t)i, false);
}
void bench_setup() {
  by_watchdog = SRC_SRSR & SRC_SRSR_WDOG3_RST_B;
  SRC_SRSR = SRC_SRSR_WDOG3_RST_B;  /* writing a one clears it */
  hal_init();
  hal_watchdog_start(2000);
}
void bench_loop() {
  static const char *const NAME[AIN_COUNT] = {"MAP", "Fuel", "Oil", "Throttle", "Coolant", "Intake", "Lambda", "Battery"};
  uint32_t now = millis();
  hal_watchdog_kick();
  if (off_at && (int32_t)(now - off_at) >= 0) { all_off(); off_at = 0; }
  if (Serial.available()) {
    int k = Serial.read();
    all_off();
    off_at = now + 500;
    if (k == 'b') hal_pwm(PWM_BOOST, 50);
    else if (k == 'n') hal_pwm(PWM_N2O, 50);
    else if (k == 'r') hal_output(OUT_N2O_RELAY, true);
    else if (k == 'e') hal_output(OUT_ENGINE_STOP, true);
    else if (k == 's') hal_output(OUT_SHIFT, true);
    else if (k == 'l') hal_output(OUT_WARN, true);
    else if (k >= '0' && k <= '9') {  /* 0 = pins held low, 9 = fully on, else half-volt steps */
      float v = k == '9' ? 99.0f : (k - '0') * 0.5f;
      hal_dac_volts(DAC_FUEL, v); hal_dac_volts(DAC_TIMING, v);
    } else if (k == 'w') {  /* hang on purpose with the shift light on: it must go out as the box restarts */
      hal_output(OUT_SHIFT, true);
      hal_watchdog_start(50);
      for (;;) {}
    }
  }
  td_frame_t f;
  static uint32_t frames, last_id;
  while (hal_can_read(&f)) { frames++; last_id = f.id; }
  if (now - print_at < 500 || !Serial) return;
  print_at = now;
  Serial.printf("\n%sKeys: b boost, n nitrous pulse, r nitrous relay, e engine stop, s shift, l warning, 0-9 trim volts, w watchdog\n",
                by_watchdog ? "RESTARTED BY WATCHDOG. " : "");
  for (int i = 0; i < AIN_COUNT; i++) Serial.printf("%s %.3f V  ", NAME[i], (double)hal_analog((hal_ain_t)i));
  Serial.printf("\nTach %.1f Hz  Driveshaft %.1f Hz  Wheel %.1f Hz  Arm %d  Trans brake %d  Ignition %d  CAN frames %lu, last 0x%lX\n",
                (double)hal_frequency(FIN_TACH), (double)hal_frequency(FIN_DRIVESHAFT), (double)hal_frequency(FIN_WHEEL),
                hal_digital(DIN_ARM), hal_digital(DIN_TRANSBRAKE), hal_digital(DIN_IGNITION), frames, last_id);
}
