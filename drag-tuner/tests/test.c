#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "td_bridge.h"

static int checks;
#define CHECK(c) do { checks++; if (!(c)) { printf("FAIL line %d: %s\n", __LINE__, #c); exit(1); } } while (0)
#define NEAR(a, b, tol) CHECK(fabs((double)(a) - (double)(b)) <= (tol))

static td_t T;
static sim_t S;
static uint32_t ms;
static float in[TD_CH_COUNT];
static uint32_t dead;  /* channels that send nothing */

static void go(int n) {
  for (int i = 0; i < n; i += 5) {
    ms += 5;
    for (int c = 0; c < TD_CH_COUNT; c++) if (!(dead >> c & 1)) td_input(&T, (td_channel_t)c, in[c], ms);
    td_step(&T, ms);
    CHECK(T.out.timing_deg <= 0);
    CHECK(T.out.fuel_pct <= T.tune.param[TD_P_FUEL_ADD_MAX] && T.out.fuel_pct >= -T.tune.param[TD_P_FUEL_CUT_MAX]);
    CHECK(T.out.boost_duty >= 0 && T.out.boost_duty <= T.tune.param[TD_P_BOOST_DUTY_MAX]);
    CHECK(T.out.n2o_duty >= 0 && T.out.n2o_duty <= 100);
  }
}
/* A healthy car at 15 psi, on target, at launch in the given mode. */
static void launch(sim_car_t car, td_mode_t mode) {
  td_tune_t n;
  sim_tune(&n, car);
  n.param[TD_P_MODE] = mode;
  ms = 4294966000u;  /* the clock rolls over during every test */
  dead = 0;
  const float ok[TD_CH_COUNT] = {6000, 101.3f + 15 / 0.145038f, 100, 0.80f, 0, 0, 70, 75, 170, 100, 13.5f, 1, 1};
  memcpy(in, ok, sizeof in);
  td_init(&T);
  CHECK(td_set_tune(&T, &n));
  if (car != SIM_TURBO) { in[TD_CH_MAP] = 98; in[TD_CH_LAMBDA] = car == SIM_NITROUS ? .84f : .87f; in[TD_CH_FUEL] = 58; }
  go(200);
  CHECK(T.state == TD_STAGED);
  in[TD_CH_TBRAKE] = 0;
  go(50);
  CHECK(T.state == TD_RUN);
}
static bool idle_out(void) { return T.out.fuel_pct == 0 && T.out.timing_deg == 0 && T.out.boost_duty == 0 && T.out.n2o_duty == 0 && !T.out.n2o_arm; }

static void test_states(void) {
  launch(SIM_TURBO, TD_LIVE);
  CHECK(!td_set_param(&T, TD_P_FUEL_GAIN, 1));      /* locked while armed */
  CHECK(!td_set_curve(&T, TD_C_BOOST, 0, 1));
  in[TD_CH_ARM] = 0; go(50); CHECK(T.state == TD_RUN);  /* switch bounce */
  in[TD_CH_ARM] = 1; go(50); CHECK(T.state == TD_RUN);
  in[TD_CH_TPS] = 10; go(400); CHECK(T.state == TD_COAST && idle_out());
  in[TD_CH_TPS] = 100; go(400); CHECK(T.state == TD_COAST);  /* no relaunch without disarming */
  in[TD_CH_ARM] = 0; go(200); CHECK(T.state == TD_IDLE);
  CHECK(td_set_param(&T, TD_P_FUEL_GAIN, 99) && T.tune.param[TD_P_FUEL_GAIN] == 10);  /* clamped */
  CHECK(!td_set_param(&T, TD_P_FUEL_GAIN, NAN) && !td_set_param(&T, TD_P_COUNT, 1) && !td_set_param(&T, -1, 1));
  CHECK(!td_set_curve(&T, TD_C_TIME, 2, 9));        /* would go backwards */

  launch(SIM_TURBO, TD_LIVE);
  in[TD_CH_ARM] = 0; go(150); CHECK(T.state == TD_IDLE && idle_out());  /* disarm mid-run hands back */
  launch(SIM_TURBO, TD_LIVE);
  go(16000); CHECK(T.state == TD_COAST);            /* the time limit ends a run */
  /* Backing out of the beams is not a launch. */
  launch(SIM_TURBO, TD_LIVE);
  in[TD_CH_ARM] = 0; go(200); in[TD_CH_ARM] = 1; in[TD_CH_TBRAKE] = 1; go(50); CHECK(T.state == TD_STAGED);
  in[TD_CH_TPS] = 5; in[TD_CH_TBRAKE] = 0; go(20); CHECK(T.state == TD_ARMED);
  /* Cars with no trans brake launch on wheel speed. */
  in[TD_CH_ARM] = 0; go(200);
  CHECK(td_set_param(&T, TD_P_LAUNCH_SRC, 1));
  in[TD_CH_ARM] = 1; in[TD_CH_TPS] = 100; go(50); CHECK(T.state == TD_ARMED);
  in[TD_CH_MPH] = 5; go(10); CHECK(T.state == TD_RUN);
}

static void test_controls(void) {
  launch(SIM_TURBO, TD_LIVE);
  go(400);
  NEAR(T.out.fuel_pct, 0, 0.01);
  in[TD_CH_LAMBDA] = 0.84f; go(200); CHECK(T.out.fuel_pct > 1);   /* lean: adds fuel */
  float lean = T.out.fuel_pct;
  in[TD_CH_LAMBDA] = 0.76f; go(200); CHECK(T.out.fuel_pct < lean && lean - T.out.fuel_pct < 0.6f * lean); /* removes slower */
  in[TD_CH_LAMBDA] = 0.90f; go(3000); NEAR(T.out.fuel_pct, 10, 0.001);  /* and stops at its limit */

  launch(SIM_TURBO, TD_LIVE);
  float planned = T.out.timing_deg;
  in[TD_CH_DS] = 5000; go(50); CHECK(T.out.timing_deg <= planned - 5);   /* spin: timing out fast */
  CHECK(T.boost_target < 9);
  in[TD_CH_DS] = 100; float before = T.out.timing_deg; go(100);
  CHECK(T.out.timing_deg > before && T.out.timing_deg < before + 5);      /* grip: back in slowly */

  /* Timed mode follows the clock and ignores lambda, driveshaft and boost feedback. */
  launch(SIM_TURBO, TD_TIMED);
  in[TD_CH_LAMBDA] = 0.88f; in[TD_CH_DS] = 9000; go(700);
  CHECK(T.out.fuel_pct == 0 && T.out.boost_duty > 0 && T.out.timing_deg > -4);
  float duty = T.out.boost_duty;
  launch(SIM_TURBO, TD_TIMED);
  go(700); NEAR(T.out.boost_duty, duty, 0.001);

  launch(SIM_TURBO, TD_LOG_ONLY);
  in[TD_CH_LAMBDA] = 0.90f; in[TD_CH_DS] = 9000; go(1000);
  CHECK(idle_out() && !T.out.engine_stop);
  in[TD_CH_OIL] = 5; go(500);
  CHECK(T.out.warn_light && idle_out() && !T.out.engine_stop);  /* warns, touches nothing */
}

static void test_nitrous(void) {
  launch(SIM_NITROUS, TD_LIVE);
  go(2000); CHECK(T.out.n2o_arm && T.out.n2o_duty > 40);
  struct { int ch; float bad; } no[] = {{TD_CH_TPS, 80}, {TD_CH_RPM, 7600}, {TD_CH_RPM, 3000}, {TD_CH_LAMBDA, 9}, {TD_CH_FUEL, -5}, {TD_CH_MAP, 0}};
  for (unsigned i = 0; i < sizeof no / sizeof no[0]; i++) {
    float was = in[no[i].ch];
    in[no[i].ch] = no[i].bad; go(5);
    CHECK(!T.out.n2o_arm && T.out.n2o_duty == 0);  /* off on the very next pass */
    in[no[i].ch] = was; go(20);
    CHECK(T.out.n2o_arm);
  }
  in[TD_CH_FUEL] = 40; go(200);
  CHECK(T.faults & TD_F_FUEL && !T.out.n2o_arm && T.out.engine_stop);
}

static void test_protection(void) {
  struct { int ch; float bad; uint16_t bit; } f[] = {
    {TD_CH_OIL, 10, TD_F_OIL}, {TD_CH_FUEL, 40, TD_F_FUEL}, {TD_CH_LAMBDA, 1.05f, TD_F_LEAN},
    {TD_CH_MAP, 330, TD_F_OVERBOOST}, {TD_CH_RPM, 9000, TD_F_OVERREV}};
  for (int i = 0; i < 5; i++) {
    launch(SIM_TURBO, TD_LIVE);
    in[TD_CH_LAMBDA] = 0.84f; go(800);
    float good = in[f[i].ch];
    in[f[i].ch] = f[i].bad; go(100); CHECK(!T.out.engine_stop);   /* a blip is ignored */
    go(50); CHECK(T.out.engine_stop && T.faults & f[i].bit);
    CHECK(T.out.boost_duty == 0 && T.out.fuel_pct > 0);           /* never leans out while stopping */
    in[f[i].ch] = good; go(500); CHECK(T.out.engine_stop);        /* latched */
    in[TD_CH_ARM] = 0; go(200); CHECK(!T.out.engine_stop && T.faults == 0);
  }
  /* Losing a sensor never stops the engine; it only takes that control away. */
  for (int c = 0; c < TD_CH_ARM; c++) {
    launch(SIM_TURBO, TD_LIVE);
    in[TD_CH_LAMBDA] = 0.84f; in[TD_CH_DS] = 5000; go(800);
    dead = 1u << c; go(4000);
    CHECK(!T.out.engine_stop);
    if (c == TD_CH_LAMBDA) CHECK(T.out.fuel_pct == 0);
    if (c == TD_CH_DS) CHECK(T.retard == 0);
    if (c == TD_CH_MAP) CHECK(T.out.boost_duty == 0);
    if (c == TD_CH_RPM || c == TD_CH_TPS) CHECK(idle_out());
  }
  /* A cut speed-sensor wire reads zero. */
  launch(SIM_TURBO, TD_LIVE);
  in[TD_CH_RPM] = 0; go(10); CHECK(T.faults & TD_F_HANDBACK && idle_out());
  launch(SIM_TURBO, TD_LIVE);
  in[TD_CH_MPH] = 60; in[TD_CH_DS] = 0; go(10); CHECK(T.faults & TD_F_DS);
  launch(SIM_TURBO, TD_LIVE);
  in[TD_CH_LAMBDA] = NAN; go(500); CHECK(T.faults & TD_F_LAMBDA && isfinite(T.out.fuel_pct));
}

/* Garbage on every input must never push an output past its limits (checked in go). */
static void test_noise(void) {
  srand(1);
  for (int k = 0; k < 40; k++) {
    launch((sim_car_t)(k % 3), k & 1 ? TD_LIVE : TD_TIMED);
    for (int i = 0; i < 400; i++) {
      int c = rand() % TD_CH_COUNT;
      in[c] = rand() % 20 ? (float)(rand() % 12000) / (float)(1 + rand() % 100) : rand() & 1 ? INFINITY : NAN;
      dead = rand() % 10 ? 0 : (uint32_t)rand();
      go(10);
      CHECK(!T.out.n2o_arm || T.state == TD_RUN);
      CHECK(T.state == TD_RUN || T.state == TD_STAGED || idle_out());
      if (rand() % 50 == 0) { in[TD_CH_ARM] = 0; go(150); in[TD_CH_ARM] = in[TD_CH_TBRAKE] = 1; in[TD_CH_TPS] = 100; go(20); in[TD_CH_TBRAKE] = 0; }
    }
  }
}

static float simulate(sim_car_t car, sim_scene_t sc, td_mode_t mode) {
  td_tune_t n;
  sim_tune(&n, car); n.param[TD_P_MODE] = mode;
  td_init(&T); td_set_tune(&T, &n); sim_init(&S, car, sc);
  while (S.ms < 17000) { sim_step(&S, &T); td_step(&T, S.ms); }
  return S.slip1320;
}
static void test_sim(void) {
  CHECK(simulate(SIM_TURBO, SIM_SLICK, TD_LIVE) < simulate(SIM_TURBO, SIM_SLICK, TD_LOG_ONLY) - 0.5f);
  simulate(SIM_TURBO, SIM_LEAN, TD_LIVE);
  NEAR(td_learned(&T, 6), 8.5, 1);   /* it finds the fuel error built into the demo car */
  simulate(SIM_TURBO, SIM_PUMP, TD_LIVE); CHECK(S.stopped && T.faults & TD_F_FUEL);
  simulate(SIM_TURBO, SIM_OIL, TD_LIVE); CHECK(S.stopped && T.faults & TD_F_OIL);
  simulate(SIM_TURBO, SIM_O2, TD_LIVE); CHECK(!S.stopped && T.faults == TD_F_LAMBDA);
}

static void test_can(void) {
  td_canmap_t m[] = {{0x10, TD_CH_RPM, 0, 2, false, false, 1, 0}, {0x10, TD_CH_CLT, 2, 2, true, true, 0.1f, 5}, {0x10, TD_CH_TPS, 7, 2, false, false, 1, 0}};
  td_frame_t f = {0x10, 8, {0x17, 0x70, 0x9C, 0xFF}};
  td_init(&T);
  CHECK(td_can_input(&T, m, 3, &f, 0) == 2);  /* the third row runs off the end */
  NEAR(T.ch[TD_CH_RPM], 6000, 0); NEAR(T.ch[TD_CH_CLT], -5, 0.001);
  f.len = 2; CHECK(td_can_input(&T, m, 3, &f, 0) == 1);

  launch(SIM_TURBO, TD_LIVE);
  in[TD_CH_CLT] = -12.5f; in[TD_CH_LAMBDA] = .85f; in[TD_CH_DS] = 4000; go(900); dead = 1u << TD_CH_OIL; go(400);
  static td_t v;
  td_frame_t live[TD_CAN_LIVE_FRAMES], e;
  td_init(&v);
  td_can_live(&T, live);
  for (int i = 0; i < TD_CAN_LIVE_FRAMES; i++) CHECK(td_can_mirror(&v, &live[i], T.now_ms));
  CHECK(v.state == T.state && v.faults == T.faults);
  NEAR(td_run_s(&v), td_run_s(&T), 0.002);
  NEAR(v.out.fuel_pct, T.out.fuel_pct, 0.01); NEAR(v.out.timing_deg, T.out.timing_deg, 0.01); NEAR(v.out.boost_duty, T.out.boost_duty, 0.01);
  for (int c = 0; c < TD_CH_COUNT; c++) {
    CHECK(td_valid(&v, (td_channel_t)c) == td_valid(&T, (td_channel_t)c));
    if (td_valid(&T, (td_channel_t)c)) NEAR(v.ch[c], T.ch[c], 0.51);
  }
  td_event_t ev = {7, 4321, TD_A_TIMING, TD_R_SLIP, -1.5f, -7.25f};
  e = td_can_event(&ev);
  CHECK(td_can_mirror(&v, &e, 0) && v.event[0].t_ms == 4321 && v.event[0].action == TD_A_TIMING && v.event[0].reason == TD_R_SLIP);
  NEAR(v.event[0].after, -7.25, 0.001);

  td_frame_t set = td_can_make_set(-1, TD_P_OIL_MIN, 25), ack;
  CHECK(td_can_handle_set(&T, &set, &ack) && ack.data[2] == 0);  /* refused in a run */
  td_init(&T);
  CHECK(td_can_handle_set(&T, &set, &ack) && ack.data[2] == 1 && T.tune.param[TD_P_OIL_MIN] == 25);
  set = td_can_make_set(200, 9, 1); CHECK(td_can_handle_set(&T, &set, &ack) && ack.data[2] == 0);
  set = td_can_make_set(-1, 250, 1); CHECK(td_can_handle_set(&T, &set, &ack) && ack.data[2] == 0);
}

static void test_volts(void) {
  NEAR(td_trim_volts(0, TD_FUEL_SPAN), 2.5, 1e-6);
  NEAR(td_trim_volts(10, TD_FUEL_SPAN), 3.5, 1e-6);
  NEAR(td_trim_volts(-99, TD_TIMING_SPAN), 0.5, 1e-6);
}

static char *file(const char *path) {
  static char b[20000];
  FILE *f = fopen(path, "r");
  CHECK(f != NULL);
  b[fread(b, 1, sizeof b - 1, f)] = 0;
  fclose(f);
  return b;
}
static void test_files(void) {
  static char buf[65536], again[65536];
  td_tune_t a, b;
  const char *p[] = {"profiles/turbo-v8.tdt", "profiles/nitrous-small-block.tdt", "profiles/naturally-aspirated.tdt"};
  for (int i = 0; i < 3; i++) {
    CHECK(tb_tune_load(file(p[i]), &a) == 0);
    CHECK(a.param[TD_P_MODE] == TD_LOG_ONLY);
    CHECK(tb_tune_save(&a, buf, sizeof buf) > 0 && tb_tune_load(buf, &b) == 0);
    CHECK(tb_tune_save(&b, again, sizeof again) > 0 && !strcmp(buf, again));
  }
  CHECK(tb_tune_load("", &a) != 0 && tb_tune_load("FUEL_EN 1\n", &a) == 1);
  CHECK(tb_tune_load("topdawg-tune 1\nFUEL_EN 1\nNOPE 3\n", &a) == 3);
  CHECK(tb_tune_load("topdawg-tune 1\nFUEL_EN 1x\n", &a) == 2);
  CHECK(tb_tune_load("topdawg-tune 1\ncurve BOOST 1 2 3\n", &a) == 2);
  CHECK(tb_tune_load("topdawg-tune 1\nBOOST_MAX 500\n", &a) != 0);  /* out of range is an error, not a clamp */
  CHECK(tb_tune_save(&b, buf, 40) == 0);
  static td_canmap_t m[64];
  int n;
  CHECK(tb_map_load(file("maps/generic-node.map"), m, 64, &n) == 0 && n == TD_CH_COUNT);
  CHECK(tb_map_load(file("maps/megasquirt-dash.map"), m, 64, &n) == 0 && n == 7);
  CHECK(tb_map_load("0x5E8 RPM 7 2 be u 1 0\n", m, 64, &n) == 1);
  td_init(&T);
  CHECK(tb_meta(buf, sizeof buf) > 0 && tb_frame(&T, 0, buf, sizeof buf) > 0 && tb_tune_json(&T, buf, sizeof buf) > 0);
}

int main(void) {
  test_states(); test_controls(); test_nitrous(); test_protection(); test_noise();
  test_sim(); test_can(); test_volts(); test_files();
  printf("core: %d checks passed\n", checks);
  return 0;
}
