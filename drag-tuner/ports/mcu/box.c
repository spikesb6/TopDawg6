/* Control-box firmware: sensors in, core, outputs. The board is behind hal.h
 * and the car is in car.h. */
#include "hal.h"
#include "car.h"

/* The last row matches nothing; it is there so the list may be empty. */
static const td_canmap_t ECU_MAP[] = { CAR_ECU_MAP {0xFFFFFFFFu, 0, 0, 0, false, false, 0, 0} };
#define ECU_ROWS ((int)(sizeof ECU_MAP / sizeof ECU_MAP[0]) - 1)

static td_t T;
static uint32_t now, next_ms, last_live, sent, changed_at, over_can;
static bool changed;

/* Give the core a wired reading, unless the ECU supplies that one over CAN. */
static void feed(td_channel_t ch, float v) {
  if (!(over_can >> ch & 1)) td_input(&T, ch, v, now);
}

/* A 0.5-4.5 V sender. Outside 0.25-4.75 V the wire is cut or shorted: feed
 * nothing, and the reading times out as a lost sensor. */
static void sender(hal_ain_t pin, td_channel_t ch, float at05, float at45) {
  float v = hal_analog(pin);
  if (v > 0.25f && v < 4.75f) feed(ch, at05 + (v - 0.5f) * 0.25f * (at45 - at05));
}
/* GM-type 2-wire temperature sender with a 2,490 ohm pull-up to 5 V. */
static void thermistor(hal_ain_t pin, td_channel_t ch) {
  static const struct { float ohm, f; } T1[] = {{100700, -40}, {28680, 0}, {9420, 32}, {2796, 77}, {1459, 104}, {667, 140}, {332, 176}, {177, 212}, {100, 248}, {70, 270}};
  float v = hal_analog(pin);
  if (v < 0.05f || v > 4.9f) return;
  float r = 2490 * v / (5 - v);
  for (int i = 1; i < 10; i++)
    if (r >= T1[i].ohm && r <= T1[i - 1].ohm) {
      feed(ch, T1[i].f + (r - T1[i].ohm) / (T1[i - 1].ohm - T1[i].ohm) * (T1[i - 1].f - T1[i].f));
      return;
    }
}

static void read_sensors(void) {
  feed(TD_CH_ARM, hal_digital(DIN_ARM));
  feed(TD_CH_TBRAKE, hal_digital(DIN_TRANSBRAKE));
  feed(TD_CH_RPM, hal_frequency(FIN_TACH) * 60 / TACH_PULSES);
  feed(TD_CH_DS, hal_frequency(FIN_DRIVESHAFT) * 60 / DS_TEETH);
  feed(TD_CH_MPH, hal_frequency(FIN_WHEEL) / WHEEL_TEETH * WHEEL_FT * 0.681818f);
  sender(AIN_MAP, TD_CH_MAP, MAP_KPA_AT_05V, MAP_KPA_AT_45V);
  sender(AIN_FUEL, TD_CH_FUEL, FUEL_PSI_AT_05V, FUEL_PSI_AT_45V);
  sender(AIN_OIL, TD_CH_OIL, OIL_PSI_AT_05V, OIL_PSI_AT_45V);
  sender(AIN_TPS, TD_CH_TPS, (0.5f - TPS_CLOSED_V) / (TPS_OPEN_V - TPS_CLOSED_V) * 100, (4.5f - TPS_CLOSED_V) / (TPS_OPEN_V - TPS_CLOSED_V) * 100);
  thermistor(AIN_CLT, TD_CH_CLT);
  thermistor(AIN_IAT, TD_CH_IAT);
  float v = hal_analog(AIN_LAMBDA);
  if (v > 0.05f && v < 4.95f) feed(TD_CH_LAMBDA, LAMBDA_AT_0V + v * 0.2f * (LAMBDA_AT_5V - LAMBDA_AT_0V));
  v = hal_analog(AIN_BATT);
  if (v > 0) feed(TD_CH_BATT, v);
}

static void write_outputs(const td_out_t *o) {
  hal_pwm(PWM_BOOST, o->boost_duty);
  hal_pwm(PWM_N2O, o->n2o_duty);
  hal_output(OUT_N2O_RELAY, o->n2o_arm);
  hal_output(OUT_ENGINE_STOP, o->engine_stop);
  hal_output(OUT_SHIFT, o->shift_light);
  hal_output(OUT_WARN, o->warn_light);
  hal_dac_volts(DAC_FUEL, td_trim_volts(o->fuel_pct, TD_FUEL_SPAN));
  hal_dac_volts(DAC_TIMING, td_trim_volts(o->timing_deg, TD_TIMING_SPAN));
}

void box_setup(void) {
  td_tune_t saved;
  hal_init();
  td_init(&T);  /* the defaults are log-only: a box with no tune does nothing to the car */
  if (hal_tune_load(&saved)) td_set_tune(&T, &saved);
  over_can = 0;
  for (int i = 0; i < ECU_ROWS; i++) over_can |= 1u << ECU_MAP[i].ch;
  last_live = sent = 0;
  changed = false;
  next_ms = hal_ms();
  hal_watchdog_start(50);
}

void box_loop(void) {
  td_frame_t f, ack;
  now = hal_ms();
  /* At most a few a pass, so a flooded bus cannot starve the control loop. */
  for (int i = 0; i < 8 && hal_can_read(&f); i++) {
    if (td_can_handle_set(&T, &f, &ack)) {
      hal_can_send(&ack);
      if (ack.data[2]) { changed = true; changed_at = now; }
    } else td_can_input(&T, ECU_MAP, ECU_ROWS, &f, now);
  }
  if ((int32_t)(now - next_ms) < 0) return;
  next_ms = now + 5;
  read_sensors();
  write_outputs(td_step(&T, now));
  hal_watchdog_kick();  /* only after a full pass, so a stuck loop resets the box */

  for (int i = 0; sent < T.event_seq && i < 2; i++) {
    if (T.event_seq - sent > TD_EVENTS) sent = T.event_seq - TD_EVENTS;
    f = td_can_event(&T.event[sent++ % TD_EVENTS]);
    hal_can_send(&f);
  }
  if (now - last_live >= 50) {
    td_frame_t live[TD_CAN_LIVE_FRAMES];
    td_can_live(&T, live);
    for (int i = 0; i < TD_CAN_LIVE_FRAMES; i++) hal_can_send(&live[i]);
    last_live = now;
  }
  /* Write flash only when parked and a second after the last change. */
  if (changed && !td_locked(&T) && now - changed_at > 1000) {
    changed = false;
    hal_tune_save(&T.tune);
  }
}
