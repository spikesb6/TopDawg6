/* Control-box firmware: sensors in, core, outputs. Needs a hal.c for the board. */
#include "hal.h"

/* ---- edit for the car: sensor scaling ---- */
#define TACH_PULSES 4.0f        /* per engine turn: V8 tach output = 4 */
#define DS_TEETH 1.0f           /* magnets or teeth on the driveshaft collar */
#define WHEEL_TEETH 4.0f
#define WHEEL_FT 6.80f          /* front tire roll-out */
#define MAP_KPA_AT_05V 20.0f    /* pressure at 0.5 V and at 4.5 V: read them off the sensor's data sheet */
#define MAP_KPA_AT_45V 400.0f
#define PRESSURE_PSI 100.0f     /* fuel and oil senders: 0.5 V = 0, 4.5 V = this */
#define LAMBDA_AT_0V 0.50f      /* wideband controller's 0-5 V output */
#define LAMBDA_AT_5V 1.523f
#define TPS_CLOSED_V 0.60f
#define TPS_OPEN_V 4.40f

static td_t T;
static uint32_t now;

/* A 0.5-4.5 V sender. Outside 0.25-4.75 V the wire is cut or shorted: feed
 * nothing, and the reading times out as a lost sensor. */
static void sender(hal_ain_t pin, td_channel_t ch, float at05, float at45) {
  float v = hal_analog(pin);
  if (v > 0.25f && v < 4.75f) td_input(&T, ch, at05 + (v - 0.5f) * 0.25f * (at45 - at05), now);
}
/* GM-type 2-wire temperature sender with a 2,490 ohm pull-up to 5 V. */
static void thermistor(hal_ain_t pin, td_channel_t ch) {
  static const struct { float ohm, f; } T1[] = {{100700, -40}, {28680, 0}, {9420, 32}, {2796, 77}, {1459, 104}, {667, 140}, {332, 176}, {177, 212}, {100, 248}, {70, 270}};
  float v = hal_analog(pin);
  if (v < 0.05f || v > 4.9f) return;
  float r = 2490 * v / (5 - v);
  for (int i = 1; i < 10; i++)
    if (r >= T1[i].ohm && r <= T1[i - 1].ohm) {
      td_input(&T, ch, T1[i].f + (r - T1[i].ohm) / (T1[i - 1].ohm - T1[i].ohm) * (T1[i - 1].f - T1[i].f), now);
      return;
    }
}

static void read_sensors(void) {
  td_input(&T, TD_CH_ARM, hal_digital(DIN_ARM), now);
  td_input(&T, TD_CH_TBRAKE, hal_digital(DIN_TRANSBRAKE), now);
  td_input(&T, TD_CH_RPM, hal_frequency(FIN_TACH) * 60 / TACH_PULSES, now);
  td_input(&T, TD_CH_DS, hal_frequency(FIN_DRIVESHAFT) * 60 / DS_TEETH, now);
  td_input(&T, TD_CH_MPH, hal_frequency(FIN_WHEEL) / WHEEL_TEETH * WHEEL_FT * 0.681818f, now);
  sender(AIN_MAP, TD_CH_MAP, MAP_KPA_AT_05V, MAP_KPA_AT_45V);
  sender(AIN_FUEL, TD_CH_FUEL, 0, PRESSURE_PSI);
  sender(AIN_OIL, TD_CH_OIL, 0, PRESSURE_PSI);
  sender(AIN_TPS, TD_CH_TPS, (0.5f - TPS_CLOSED_V) / (TPS_OPEN_V - TPS_CLOSED_V) * 100, (4.5f - TPS_CLOSED_V) / (TPS_OPEN_V - TPS_CLOSED_V) * 100);
  thermistor(AIN_CLT, TD_CH_CLT);
  thermistor(AIN_IAT, TD_CH_IAT);
  float v = hal_analog(AIN_LAMBDA);
  if (v > 0.05f && v < 4.95f) td_input(&T, TD_CH_LAMBDA, LAMBDA_AT_0V + v * 0.2f * (LAMBDA_AT_5V - LAMBDA_AT_0V), now);
  td_input(&T, TD_CH_BATT, hal_analog(AIN_BATT), now);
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

int main(void) {
  uint32_t last_live = 0, sent = 0, changed_at = 0;
  bool changed = false;
  td_tune_t saved;
  hal_init();
  td_init(&T);  /* the defaults are log-only: a box with no tune does nothing to the car */
  if (hal_tune_load(&saved)) td_set_tune(&T, &saved);
  hal_watchdog_start(50);
  uint32_t next = hal_ms();
  for (;;) {
    td_frame_t f, ack;
    while (hal_can_read(&f))
      if (td_can_handle_set(&T, &f, &ack)) {
        hal_can_send(&ack);
        if (ack.data[2]) { changed = true; changed_at = hal_ms(); }
      }
    now = hal_ms();
    if ((int32_t)(now - next) < 0) continue;
    next = now + 5;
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
    if (changed && !td_locked(&T) && now - changed_at > 1000) { hal_tune_save(&T.tune); changed = false; }
  }
}
