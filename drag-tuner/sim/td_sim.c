#include "td_sim.h"

#define MASS 1450.0f       /* kg, car and driver */
#define TIRE_R 0.356f      /* 28 in tall */
#define AXLE 3.55f
#define G 9.81f

static float clampf(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }
static float maxf(float a, float b) { return a > b ? a : b; }
static float noise(sim_t *s, float amp) {
  s->noise ^= s->noise << 13; s->noise ^= s->noise >> 17; s->noise ^= s->noise << 5;
  return ((float)(s->noise & 0xFFFF) / 32768.0f - 1) * amp;
}

void sim_init(sim_t *s, sim_car_t car, sim_scene_t scene) {
  *s = (sim_t){0};
  s->car = car; s->scene = scene;
  s->noise = 0x1234567;
  s->rpm = 1100; s->lambda = 0.95f; s->fuel_psi = 58; s->gear = 1;
  for (int i = 0; i < 100; i++) s->delay[i] = 0.95f;
}

void sim_tune(td_tune_t *n, sim_car_t car) {
  td_defaults(n);
#define CURVE(c, ...) do { const float v[TD_PTS] = {__VA_ARGS__}; \
    for (int i = 0; i < TD_PTS; i++) n->curve[TD_C_##c][i] = v[i]; } while (0)
  n->param[TD_P_MODE] = TD_LIVE;
  if (car == SIM_TURBO) {
    CURVE(LAMBDA, .80f, .80f, .80f, .80f, .79f, .78f, .78f, .78f);
    CURVE(DS, 500, 900, 1500, 2250, 3600, 5050, 6450, 7750);
    CURVE(RETARD, 4, 3, 2, 0, 0, 0, 0, 0);
    CURVE(BOOST, 9, 11, 14, 17, 20, 22, 23, 23);
    CURVE(DUTY, 5, 14, 27, 41, 55, 64, 68, 68);
  } else {
    n->param[TD_P_BOOST_EN] = 0;
    n->param[TD_P_LEAN_PSI] = -3;
    n->param[TD_P_LEAN_MAX] = 1.0f;
    CURVE(LAMBDA, .87f, .87f, .87f, .87f, .87f, .87f, .87f, .87f);
    CURVE(DS, 500, 800, 1350, 1850, 2700, 3850, 4850, 5900);
    if (car == SIM_NITROUS) {
      n->param[TD_P_N2O_EN] = 1;
      CURVE(LAMBDA, .84f, .84f, .84f, .84f, .84f, .84f, .84f, .84f);
      CURVE(RETARD, 0, 2, 4, 6, 6, 6, 6, 6);
      CURVE(N2O, 0, 20, 45, 70, 100, 100, 100, 100);
    }
  }
#undef CURVE
}

static float torque_curve(float rpm) {  /* Nm, naturally aspirated V8 */
  float x = (rpm - 5000) / 4200;
  return maxf(640 * (1 - x * x), 100);
}

void sim_step(sim_t *s, td_t *t) {
  const float dt = 0.005f;
  s->ms += 5;
  float now = (float)s->ms * 0.001f, launch = SIM_LAUNCH_MS * 0.001f;
  bool brake = s->ms > 1000 && s->ms < SIM_LAUNCH_MS;
  float run = maxf(now - launch, 0);
  const td_out_t *o = &t->out;
  int mode = (int)t->tune.param[TD_P_MODE];
  bool box = mode != TD_LOG_ONLY;

  if (o->engine_stop) s->stopped = true;
  float want = s->finished || s->stopped ? 0 : s->ms > 1500 ? 100 : 0;
  s->throttle += clampf(want - s->throttle, -8, 8);

  if (s->ms >= SIM_LAUNCH_MS) s->launched = true;

  /* Turbo: the box drives the solenoid, or in log-only the ECU runs the same base duty. */
  float duty = o->boost_duty;
  if (!box || t->tune.param[TD_P_BOOST_EN] < 0.5f) {
    int k = 0;
    while (k < TD_PTS - 1 && run >= t->tune.curve[TD_C_TIME][k + 1]) k++;
    duty = t->tune.curve[TD_C_DUTY][k];
  }
  float goal = s->car == SIM_TURBO ? (8 + duty * 0.22f) * clampf((s->rpm - 2000) / 2500, 0, 1) * s->throttle * 0.01f : 0;
  s->boost += (goal - s->boost) * dt / (goal > s->boost ? 0.35f : 0.12f);

  /* Fuel: the ECU's base table has an error that the trim must cover. */
  float base = s->scene == SIM_LEAN ? 0.05f + 0.035f * clampf(run / 4, 0, 1) : 0.02f * clampf(run / 6, 0, 1);
  float pump = 58 + s->boost;
  if (s->scene == SIM_PUMP && run > 2.5f) pump -= (run - 2.5f) * 14;
  s->fuel_psi += (pump - s->fuel_psi) * dt / 0.05f;
  float across = clampf((s->fuel_psi - s->boost) / 58, 0.2f, 1.2f);
  float flow = 1 + (across - 1) * 0.55f;
  float ecu = s->throttle > 50 ? t->lambda_target : 0.95f;
  if (ecu < 0.6f) ecu = 0.8f;
  float burned = ecu * (1 + base) / (flow * (1 + o->fuel_pct * 0.01f));
  s->delay[s->delay_i] = burned;
  s->delay_i = (s->delay_i + 1) % 18;  /* 90 ms */
  s->lambda += (s->delay[s->delay_i] - s->lambda) * dt / 0.04f;

  /* Power */
  float off = burned - 0.82f;
  float mix = clampf(1 - 3.0f * off * off - maxf(burned - 0.9f, 0) * 1.5f, 0.3f, 1);
  float nm = torque_curve(s->rpm) * (1 + s->boost / 14.7f * 0.9f) * mix * (1 + o->timing_deg * 0.022f);
  if (o->n2o_duty > 0) nm += o->n2o_duty * 0.01f * 205 * 5252 / maxf(s->rpm, 3000) * 1.356f;
  nm *= s->throttle * 0.01f;
  if (s->rpm > 7900 || s->stopped) nm = 0;

  /* Two-speed automatic with a loose converter */
  static const float RATIO[3] = {0, 1.80f, 1.0f};
  if (s->gear == 1 && s->rpm > 7100) s->gear = 2;
  float shaft = s->wheel / TIRE_R * 9.549f * AXLE;
  float input = shaft * RATIO[s->gear];
  float stall = s->throttle > 50 ? 4300 + s->boost * 45 : 1100;
  float goal_rpm = maxf(input * 1.05f, stall);
  s->rpm += (goal_rpm - s->rpm) * dt / 0.05f;
  float multiply = 1 + 0.9f * clampf(1 - input / maxf(s->rpm, 1), 0, 1);

  float accel = 0;
  if (s->launched) {
    float drive = nm * multiply * RATIO[s->gear] * AXLE * 0.86f / TIRE_R;
    float mu = 2.75f + 0.1f * clampf(s->speed / 30, 0, 1);
    float ft = s->dist * 3.281f;
    if (s->scene == SIM_SLICK && ft > 25 && ft < 260) mu *= 0.50f;
    float load = MASS * G * (0.62f + clampf(s->slip_grip * 0.16f, 0, 0.26f)) + 0.5f * 1.2f * 0.6f * s->speed * s->speed;
    for (int i = 0; i < 10; i++) {  /* the tire is quick, so solve it in half-millisecond steps */
      float slip = (s->wheel - s->speed) / maxf(s->wheel, 3);
      float x = slip / 0.10f;
      float f = x <= 0 ? 0 : x < 1 ? x * (2 - x) : maxf(1 - (slip - 0.10f) * 0.9f, 0.50f);
      float push = mu * load * f;
      s->wheel += (drive - push) / 95 * 0.0005f;  /* 95 kg of driveline, felt at the tread */
      if (s->wheel < s->speed) s->wheel = s->speed;
      accel = (push - 0.5f * 1.2f * 0.75f * s->speed * s->speed - 180) / MASS;
      if (s->finished || s->stopped) accel -= 4;
      s->speed = maxf(s->speed + accel * 0.0005f, 0);
      s->dist += s->speed * 0.0005f;
    }
    s->slip_grip += (accel / G - s->slip_grip) * dt / 0.1f;
    ft = s->dist * 3.281f;
    float mph = s->speed * 2.237f;
#define MARK(feet, field) if (ft >= (feet) && s->field == 0) s->field = run
    if (ft > 1 && s->t0 == 0) s->t0 = run;  /* timing starts after about a foot of rollout */
    MARK(60, slip60); MARK(330, slip330); MARK(1000, slip1000);
    if (ft >= 660 && s->slip660 == 0) { s->slip660 = run; s->mph660 = mph; }
    if (ft >= 1320 && s->slip1320 == 0) { s->slip1320 = run; s->mph1320 = mph; s->finished = true; }
#undef MARK
  } else s->wheel = s->speed = 0;

  /* Sensors */
  uint32_t ms = s->ms;
  float oil = s->rpm < 1500 ? 45 : 68 + noise(s, 1);
  if (s->scene == SIM_OIL && run > 3) oil = maxf(68 - (run - 3) * 60, 4);
  td_input(t, TD_CH_ARM, s->ms > 500, ms);
  td_input(t, TD_CH_TBRAKE, brake, ms);
  td_input(t, TD_CH_RPM, s->rpm + noise(s, 15), ms);
  td_input(t, TD_CH_MAP, (s->car == SIM_TURBO ? 101.3f : 98 - (100 - s->throttle) * 0.5f) + s->boost / 0.145038f + noise(s, 0.5f), ms);
  td_input(t, TD_CH_TPS, s->throttle, ms);
  if (!(s->scene == SIM_O2 && run > 2)) td_input(t, TD_CH_LAMBDA, s->lambda + noise(s, 0.003f), ms);
  td_input(t, TD_CH_DS, s->wheel / TIRE_R * 9.549f * AXLE + noise(s, 4), ms);
  td_input(t, TD_CH_MPH, s->speed * 2.237f, ms);
  td_input(t, TD_CH_OIL, oil, ms);
  td_input(t, TD_CH_FUEL, s->fuel_psi + noise(s, 0.4f), ms);
  td_input(t, TD_CH_CLT, 168 + run * 2, ms);
  td_input(t, TD_CH_IAT, 92 + s->boost * 1.1f, ms);
  td_input(t, TD_CH_BATT, 13.6f + noise(s, 0.05f), ms);
}
