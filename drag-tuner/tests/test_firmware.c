/* The control-box firmware (box.c) run on a PC: the demo car drives the wires,
 * and the board is replaced by the hal_ functions below. The voltage, pulse and
 * tune-saving code is the same code the Teensy runs. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../ports/mcu/box.c"
#include "../ports/teensy41/convert.h"
#include "../ports/teensy41/pulse.h"
#include "../ports/teensy41/tune_store.h"
#include "td_sim.h"

static int checks;
#define CHECK(c) do { checks++; if (!(c)) { printf("FAIL line %d at %u ms: %s\n", __LINE__, S.ms, #c); exit(1); } } while (0)
#define NEAR(a, b, tol) CHECK(fabs((double)(a) - (double)(b)) <= (tol))

static sim_t S;
static td_t W;                    /* what is true at the car */
static uint32_t us, msec, kicked, slowest_kick, dog_ms;
static float cut[AIN_COUNT];      /* 0 = good, 1 = wire cut, 2 = shorted to 5 V */
static float supply = 5.0f;
static bool cut_speed[FIN_COUNT];
static float turn[FIN_COUNT];
static pulse_t pulses[FIN_COUNT];
static bool out[OUT_COUNT];
static float pwm[PWM_COUNT], dac[DAC_COUNT];
static store_slot_t slots[STORE_SLOTS];
static int saves, flood, sent_frames;
static bool saved_locked;
static td_frame_t inbox[8], last_ack;
static int in_n;

uint32_t hal_ms(void) { return msec; }
void hal_init(void) { memset(out, 0, sizeof out); memset(pwm, 0, sizeof pwm); memset(dac, 0, sizeof dac); }
void hal_watchdog_start(uint32_t ms) { dog_ms = ms; kicked = us; }
void hal_watchdog_kick(void) {
  if (us - kicked > slowest_kick) slowest_kick = us - kicked;
  kicked = us;
}
static int adc(float volts, float scale) {
  float n = volts / scale / ADC_REF * ADC_FULL + 0.5f;
  return n < 0 ? 0 : n > ADC_FULL ? (int)ADC_FULL : (int)n;
}
static float sender_out(float v, float a, float b) { return supply * (0.1f + 0.8f * (v - a) / (b - a)); }
/* A GM-type sender, its pull-up and the input divider. */
static float therm_out(float ohms) {
  float low = 1 / (1 / ohms + 1 / (R_SENSOR_TOP + R_SENSOR_BOTTOM));
  return supply * low / (low + R_THERM_PULLUP);
}
float hal_analog(hal_ain_t pin) {
  float v = 0;
  const float *c = W.ch;
  switch (pin) {
    case AIN_MAP: v = sender_out(c[TD_CH_MAP], MAP_KPA_AT_05V, MAP_KPA_AT_45V); break;
    case AIN_FUEL: v = sender_out(c[TD_CH_FUEL], FUEL_PSI_AT_05V, FUEL_PSI_AT_45V); break;
    case AIN_OIL: v = sender_out(c[TD_CH_OIL], OIL_PSI_AT_05V, OIL_PSI_AT_45V); break;
    case AIN_TPS: v = TPS_CLOSED_V + c[TD_CH_TPS] * 0.01f * (TPS_OPEN_V - TPS_CLOSED_V); break;
    case AIN_CLT: v = therm_out(332); break;  /* 176 F */
    case AIN_IAT: v = therm_out(2796); break; /* 77 F */
    case AIN_LAMBDA: v = (c[TD_CH_LAMBDA] - LAMBDA_AT_0V) / (LAMBDA_AT_5V - LAMBDA_AT_0V) * 5; break;
    default: return counts_to_volts(adc(c[TD_CH_BATT], BATT_SCALE), BATT_SCALE);
  }
  if (cut[pin] == 1) v = pin == AIN_CLT || pin == AIN_IAT ? therm_out(1e9f) : 0;
  if (cut[pin] == 2) v = 5;
  int n = adc(v, SENSOR_SCALE), five = adc(supply, SENSOR_SCALE);
  if (pin == AIN_TPS) return counts_to_volts(n, SENSOR_SCALE);
  if (pin == AIN_LAMBDA) return lambda_volts(adc(v + 0.1f, SENSOR_SCALE), adc(0.1f, SENSOR_SCALE));
  return pin == AIN_CLT || pin == AIN_IAT ? unload_thermistor(sender_volts(n, five)) : sender_volts(n, five);
}
float hal_frequency(hal_fin_t pin) { return pulse_hz(&pulses[pin], us); }
bool hal_digital(hal_din_t pin) { return W.ch[pin == DIN_ARM ? TD_CH_ARM : TD_CH_TBRAKE] > 0.5f; }
void hal_pwm(hal_pwm_t pin, float percent) { CHECK(percent >= 0 && percent <= 100); pwm[pin] = percent; }
void hal_output(hal_out_t pin, bool on) { out[pin] = on; }
void hal_dac_volts(hal_dac_t pin, float volts) { CHECK(volts >= 0.499f && volts <= 4.501f); dac[pin] = volts; }
bool hal_can_read(td_frame_t *f) {
  if (flood) { *f = (td_frame_t){0x123, 8, {0}}; return true; }
  if (!in_n) return false;
  *f = inbox[--in_n];
  return true;
}
void hal_can_send(const td_frame_t *f) { sent_frames++; if (f->id == TD_CAN_ACK) last_ack = *f; }
bool hal_tune_load(td_tune_t *t) {
  int i = store_newest(slots);
  if (i < 0) return false;
  *t = slots[i].tune;
  return true;
}
void hal_tune_save(const td_tune_t *t) {
  store_slot_t next;
  int i = store_next(slots, t, &next);
  slots[i] = next;
  saves++;
  saved_locked = saved_locked || td_locked(&T);
}

static void spin(hal_fin_t pin, float hz) {
  if (cut_speed[pin]) return;
  for (int i = 0; i < 10; i++) {  /* tenths of a millisecond */
    turn[pin] += hz * 0.0001f;
    if (turn[pin] >= 1) { turn[pin] -= 1; pulse_edge(&pulses[pin], us + (uint32_t)i * 100); }
  }
}
static void drive_ms(uint32_t ms) {
  static uint32_t tick;
  for (uint32_t i = 0; i < ms; i++) {
    if (++tick % 5 == 0) {
      /* The car feels only what comes out of the box's pins. */
      W.out = (td_out_t){.fuel_pct = (dac[DAC_FUEL] - 2.5f) / 2 * TD_FUEL_SPAN, .timing_deg = (dac[DAC_TIMING] - 2.5f) / 2 * TD_TIMING_SPAN,
        .boost_duty = pwm[PWM_BOOST], .n2o_duty = out[OUT_N2O_RELAY] ? pwm[PWM_N2O] : 0, .engine_stop = out[OUT_ENGINE_STOP]};
      W.lambda_target = T.lambda_target;
      sim_step(&S, &W);
    }
    spin(FIN_TACH, W.ch[TD_CH_RPM] / 60 * TACH_PULSES);
    spin(FIN_DRIVESHAFT, fmaxf(W.ch[TD_CH_DS], 0) / 60 * DS_TEETH);
    spin(FIN_WHEEL, W.ch[TD_CH_MPH] / 0.681818f / WHEEL_FT * WHEEL_TEETH);
    us += 1000; msec++;
    box_loop();
    CHECK(us - kicked < dog_ms * 1000 / 2);
  }
}
static void power_on(sim_car_t car, sim_scene_t scene, int mode) {  /* mode < 0 = box with nothing saved */
  static td_tune_t n;
  store_slot_t s;
  sim_init(&S, car, scene);
  td_init(&W);
  sim_tune(&n, car);
  n.param[TD_P_MODE] = (float)(mode < 0 ? 0 : mode);
  td_set_tune(&W, &n);
  memset(slots, 0, sizeof slots); memset(cut, 0, sizeof cut); memset(cut_speed, 0, sizeof cut_speed);
  memset(pulses, 0, sizeof pulses); memset(turn, 0, sizeof turn);
  if (mode >= 0) { int i = store_next(slots, &n, &s); slots[i] = s; }
  pulses[FIN_TACH].min_gap = 700; pulses[FIN_DRIVESHAFT].min_gap = 700; pulses[FIN_WHEEL].min_gap = 700;
  us = 4294967295u - 9000000u;  /* the microsecond and millisecond clocks both roll over in every run */
  msec = 4294967295u - 7000u;
  supply = 5; saves = in_n = 0; slowest_kick = 0; saved_locked = false;
  W.ch[TD_CH_LAMBDA] = 0.95f; W.ch[TD_CH_BATT] = 13;
  box_setup();
  CHECK(dog_ms == 50);
}
static float direct(sim_car_t car, sim_scene_t scene, int mode) {  /* the same run without the wires */
  static td_t D;
  td_tune_t n;
  sim_tune(&n, car); n.param[TD_P_MODE] = (float)mode;
  td_init(&D); td_set_tune(&D, &n); sim_init(&S, car, scene);
  while (S.ms < 17000) { sim_step(&S, &D); td_step(&D, S.ms); }
  return S.slip1320;
}

static void test_runs(void) {
  static const struct { sim_car_t car; sim_scene_t scene; int mode; } R[] = {
    {SIM_TURBO, SIM_GOOD, TD_LIVE}, {SIM_TURBO, SIM_SLICK, TD_LIVE}, {SIM_TURBO, SIM_LEAN, TD_TIMED}, {SIM_NITROUS, SIM_GOOD, TD_LIVE}, {SIM_NA, SIM_SLICK, TD_LIVE}};
  for (int i = 0; i < 5; i++) {
    float want = direct(R[i].car, R[i].scene, R[i].mode);
    power_on(R[i].car, R[i].scene, R[i].mode);
    drive_ms(16000);
    printf("  car %d, track %d, mode %d: %.2f s through the box, %.2f s direct, faults %x\n", R[i].car, R[i].scene, R[i].mode, (double)S.slip1320, (double)want, T.faults);
    CHECK(S.slip1320 > 0 && T.faults == 0);
    NEAR(S.slip1320, want, 0.25);
    NEAR(T.ch[TD_CH_CLT], 176, 1); NEAR(T.ch[TD_CH_IAT], 77, 1); NEAR(T.ch[TD_CH_BATT], 13.6, 0.1);
    NEAR(T.ch[TD_CH_MAP], W.ch[TD_CH_MAP], 1.5); NEAR(T.ch[TD_CH_LAMBDA], W.ch[TD_CH_LAMBDA], 0.01);
  }
  power_on(SIM_TURBO, SIM_PUMP, TD_LIVE); drive_ms(9000);
  CHECK(out[OUT_ENGINE_STOP] && S.stopped && pwm[PWM_BOOST] == 0 && out[OUT_WARN]);
}
static void test_empty_box(void) {
  power_on(SIM_NITROUS, SIM_SLICK, -1);
  for (int i = 0; i < 1500; i++) {
    drive_ms(10);
    CHECK(pwm[PWM_BOOST] == 0 && pwm[PWM_N2O] == 0 && !out[OUT_N2O_RELAY] && !out[OUT_ENGINE_STOP] && dac[DAC_FUEL] == 2.5f && dac[DAC_TIMING] == 2.5f);
  }
}
static void test_lost_wires(void) {
  static const struct { hal_ain_t pin; int fault; } A[] = {{AIN_LAMBDA, TD_F_LAMBDA}, {AIN_MAP, TD_F_MAP}, {AIN_TPS, -1}};
  for (int kind = 1; kind <= 2; kind++) for (int i = 0; i < 3; i++) {
    power_on(SIM_TURBO, SIM_LEAN, TD_LIVE);
    drive_ms(4500); CHECK(T.state == TD_RUN && T.faults == 0);
    cut[A[i].pin] = (float)kind; drive_ms(400);
    CHECK(out[OUT_WARN]);
    if (A[i].fault > 0) CHECK(T.faults & A[i].fault);
    if (A[i].pin == AIN_LAMBDA) {  /* the fuel already added comes out gently, not in a step */
      float before = dac[DAC_FUEL];
      for (int k = 0; k < 150; k++) { drive_ms(10); CHECK(dac[DAC_FUEL] <= before && before - dac[DAC_FUEL] < 0.02f); before = dac[DAC_FUEL]; }
      CHECK(before == 2.5f);
    }
    if (A[i].pin == AIN_TPS) CHECK(pwm[PWM_BOOST] == 0 && dac[DAC_FUEL] == 2.5f && dac[DAC_TIMING] == 2.5f);
  }
  power_on(SIM_TURBO, SIM_LEAN, TD_LIVE);  /* sensor supply shorted: every sender goes at once */
  drive_ms(4500); supply = 2; drive_ms(2500);
  CHECK(!td_valid(&T, TD_CH_MAP) && !td_valid(&T, TD_CH_OIL) && !td_valid(&T, TD_CH_FUEL) && !td_valid(&T, TD_CH_CLT) && out[OUT_WARN]);
  power_on(SIM_TURBO, SIM_LEAN, TD_LIVE);
  drive_ms(4500); cut_speed[FIN_TACH] = true; drive_ms(800);
  CHECK(pwm[PWM_BOOST] == 0 && dac[DAC_FUEL] == 2.5f && dac[DAC_TIMING] == 2.5f && out[OUT_WARN]);
}
static void test_saving(void) {
  power_on(SIM_TURBO, SIM_GOOD, TD_LIVE);
  inbox[in_n++] = td_can_make_set(-1, TD_P_OIL_MIN, 25);
  drive_ms(300); CHECK(last_ack.data[2] == 1 && saves == 0);
  drive_ms(5000);  /* armed half a second in: too soon to have saved */
  CHECK(T.state == TD_RUN && saves == 0);
  inbox[in_n++] = td_can_make_set(-1, TD_P_OIL_MIN, 30);
  drive_ms(10); CHECK(last_ack.data[2] == 0);
  S.ms = 0; S.launched = false; S.speed = S.wheel = 0; sim_init(&S, SIM_TURBO, SIM_GOOD);  /* back in the pits, disarmed */
  W.ch[TD_CH_ARM] = 0;
  for (int i = 0; i < 1500 && !saves; i++) { S.ms = 0; drive_ms(1); }
  CHECK(saves == 1 && !saved_locked);
  box_setup(); CHECK(T.tune.param[TD_P_OIL_MIN] == 25);  /* and it is there after a restart */
}
static void test_busy_bus(void) {
  power_on(SIM_TURBO, SIM_GOOD, TD_LIVE);
  flood = 1; drive_ms(6000); flood = 0;
  CHECK(slowest_kick <= 10000);
}

static void test_store(void) {
  static store_slot_t s[STORE_SLOTS], n;
  td_tune_t a;
  td_defaults(&a);
  memset(s, 0xFF, sizeof s);
  CHECK(store_newest(s) == -1);  /* a new board */
  for (int k = 0; k < 6; k++) {
    a.param[TD_P_OIL_MIN] = (float)(20 + k);
    int i = store_next(s, &a, &n), old = store_newest(s);
    CHECK(i != old);
    /* Lose power at any byte: the box still has the old tune or the whole new one. */
    for (size_t b = 0; b <= sizeof n; b += 7) {
      store_slot_t t[STORE_SLOTS];
      memcpy(t, s, sizeof t);
      memcpy(&t[i], &n, b);
      int got = store_newest(t);
      if (old >= 0) CHECK(got >= 0 && (t[got].tune.param[TD_P_OIL_MIN] == 20 + k || t[got].tune.param[TD_P_OIL_MIN] == 19 + k));
    }
    s[i] = n;
    CHECK(store_newest(s) == i);
  }
  s[0].count = 0xFFFFFFFFu; s[0].sum = store_sum(&s[0]); s[1].count = 0; s[1].sum = store_sum(&s[1]);
  CHECK(store_newest(s) == 1);  /* the counter may roll over */
}
static void test_pulses(void) {
  pulse_t p = {.min_gap = 700};
  uint32_t t = 4294960000u;
  CHECK(pulse_hz(&p, t) == 0);
  for (int i = 0; i < 50; i++) { pulse_edge(&p, t); pulse_edge(&p, t + 60); pulse_edge(&p, t + 300); t += 2500; }  /* 400 Hz with ringing on each edge */
  NEAR(pulse_hz(&p, t - 2500), 400, 0.1);
  NEAR(pulse_hz(&p, t + 2500), 200, 0.1);   /* late: already reads slower */
  CHECK(pulse_hz(&p, t + 260000) == 0);
  t += 900000; pulse_edge(&p, t); CHECK(pulse_hz(&p, t) == 0);
  pulse_edge(&p, t + 100000); NEAR(pulse_hz(&p, t + 100000), 10, 0.01);
  pulse_t q = {.min_gap = 1, .n = 999999998u};  /* the edge counter near its limit */
  t = 0;
  for (int i = 0; i < 5; i++) q.edge[(q.n - 1 - (uint32_t)i) % PULSE_KEEP] = t - (uint32_t)i * 1000;
  for (int i = 0; i < 10; i++) { t += 1000; pulse_edge(&q, t); NEAR(pulse_hz(&q, t), 1000, 0.1); }
}
static void test_volts(void) {
  NEAR(counts_to_volts(adc(3, SENSOR_SCALE), SENSOR_SCALE), 3, 0.002);
  CHECK(counts_to_volts(4095, 1) < 0 && counts_to_volts(-1, 1) < 0);
  for (float s = 4.6f; s < 5.3f; s += 0.1f) NEAR(sender_volts(adc(s * 0.5f, SENSOR_SCALE), adc(s, SENSOR_SCALE)), 2.5, 0.003);
  CHECK(sender_volts(1000, adc(4.2f, SENSOR_SCALE)) < 0 && sender_volts(1000, 0) < 0);
  CHECK(unload_thermistor(5 * (R_SENSOR_TOP + R_SENSOR_BOTTOM) / (R_SENSOR_TOP + R_SENSOR_BOTTOM + R_THERM_PULLUP)) > 4.99f);  /* open circuit */
}
/* Readings the ECU sends replace the wire, and only those. */
static void test_ecu_map(void) {
  power_on(SIM_TURBO, SIM_GOOD, TD_LIVE);
  drive_ms(100);
  CHECK(T.ch_seen[TD_CH_OIL] && T.ch_seen[TD_CH_ARM]);
  for (int c = 0; c < TD_CH_COUNT; c++) if (over_can >> c & 1) CHECK(!T.ch_seen[c]);
  CHECK(over_can >> TD_CH_RPM & 1);
  inbox[in_n++] = (td_frame_t){ECU_MAP[0].id, 8, {0x12, 0x34, 0x12, 0x34, 0x12, 0x34, 0x12, 0x34}};
  drive_ms(5);
  CHECK(td_valid(&T, (td_channel_t)ECU_MAP[0].ch));
}

int main(void) {
  if (ECU_ROWS > 0) { test_ecu_map(); printf("firmware with an ECU map: %d checks passed\n", checks); return 0; }
  test_volts(); test_pulses(); test_store();
  test_runs(); test_empty_box(); test_lost_wires(); test_saving(); test_busy_bus();
  printf("firmware: %d checks passed\n", checks);
  return 0;
}
