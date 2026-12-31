#include "td.h"

typedef struct { float lo, hi; uint32_t timeout; } ch_info_t;
static const ch_info_t CH[] = {
#define X(id, label, unit, lo, hi, tmo) {(float)(lo), (float)(hi), tmo},
  TD_CHANNELS(X)
#undef X
};
typedef struct { float lo, hi, def; const char *label; } p_info_t;
static const p_info_t PI[] = {
#define X(id, group, label, unit, lo, hi, def) {(float)(lo), (float)(hi), (float)(def), label},
  TD_PARAMS(X)
#undef X
};
typedef struct { float lo, hi, def[TD_PTS]; } c_info_t;
static const c_info_t CI[] = {
#define X(id, label, unit, lo, hi, ...) {(float)(lo), (float)(hi), {__VA_ARGS__}},
  TD_CURVES(X)
#undef X
};

static float clampf(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }
static float maxf(float a, float b) { return a > b ? a : b; }
static float absf(float v) { return v < 0 ? -v : v; }
static bool is_num(float v) { return v - v == 0.0f; }  /* false for NaN and infinity */
/* Move v toward goal by at most step. */
static float toward(float v, float goal, float step) {
  return v < goal ? (v + step > goal ? goal : v + step) : (v - step < goal ? goal : v - step);
}

#define P(id) (t->tune.param[TD_P_##id])

const char *td_param_label(int id) { return id >= 0 && id < TD_P_COUNT ? PI[id].label : ""; }

void td_defaults(td_tune_t *tune) {
  for (int i = 0; i < TD_P_COUNT; i++) tune->param[i] = PI[i].def;
  for (int c = 0; c < TD_C_COUNT; c++)
    for (int k = 0; k < TD_PTS; k++) tune->curve[c][k] = CI[c].def[k];
}

void td_init(td_t *t) {
  *t = (td_t){0};
  td_defaults(&t->tune);
}

void td_input(td_t *t, td_channel_t ch, float value, uint32_t now_ms) {
  if ((unsigned)ch >= TD_CH_COUNT) return;
  t->ch[ch] = value;
  t->ch_ms[ch] = now_ms;
  t->ch_seen[ch] = true;
}

bool td_valid(const td_t *t, td_channel_t ch) {
  float v = t->ch[ch];
  /* Signed age: a reading stamped just after now_ms counts as fresh. */
  int32_t age = (int32_t)(t->now_ms - t->ch_ms[ch]);
  return t->ch_seen[ch] && is_num(v) && v >= CH[ch].lo && v <= CH[ch].hi &&
         age <= (int32_t)CH[ch].timeout;
}

bool td_locked(const td_t *t) { return t->state != TD_IDLE; }

bool td_set_param(td_t *t, int id, float value) {
  if (id < 0 || id >= TD_P_COUNT || !is_num(value) || td_locked(t)) return false;
  t->tune.param[id] = clampf(value, PI[id].lo, PI[id].hi);
  return true;
}

bool td_set_curve(td_t *t, int id, int k, float value) {
  if (id < 0 || id >= TD_C_COUNT || k < 0 || k >= TD_PTS || !is_num(value) || td_locked(t)) return false;
  value = clampf(value, CI[id].lo, CI[id].hi);
  if (id == TD_C_TIME) {
    const float *x = t->tune.curve[TD_C_TIME];
    if ((k == 0 && value != 0) || (k > 0 && value <= x[k - 1]) || (k < TD_PTS - 1 && value >= x[k + 1]))
      return false;
  }
  t->tune.curve[id][k] = value;
  return true;
}

bool td_set_tune(td_t *t, const td_tune_t *n) {
  if (td_locked(t)) return false;
  for (int i = 0; i < TD_P_COUNT; i++)
    if (!is_num(n->param[i]) || n->param[i] < PI[i].lo || n->param[i] > PI[i].hi) return false;
  for (int c = 0; c < TD_C_COUNT; c++)
    for (int k = 0; k < TD_PTS; k++) {
      float v = n->curve[c][k];
      if (!is_num(v) || v < CI[c].lo || v > CI[c].hi) return false;
      if (c == TD_C_TIME && (k ? v <= n->curve[c][k - 1] : v != 0)) return false;
    }
  t->tune = *n;
  return true;
}

float td_boost_psi(const td_t *t) { return (t->ch[TD_CH_MAP] - 101.3f) * 0.145038f; }
float td_run_s(const td_t *t) {
  return t->state == TD_RUN ? (float)(t->now_ms - t->run_start_ms) * 0.001f : 0;
}

static float curve(const td_t *t, td_curve_t c, float s) {
  const float *x = t->tune.curve[TD_C_TIME], *y = t->tune.curve[c];
  if (s <= x[0]) return y[0];
  for (int k = 1; k < TD_PTS; k++)
    if (s < x[k]) return y[k - 1] + (y[k] - y[k - 1]) * (s - x[k - 1]) / (x[k] - x[k - 1]);
  return y[TD_PTS - 1];
}

float td_learned(const td_t *t, int k) {
  if (k < 0 || k >= TD_PTS || t->learn_s[k] < 0.05f) return 0;
  return t->learn_sum[k] / t->learn_s[k];
}

float td_trim_volts(float trim, float span) { return 2.5f + 2.0f * clampf(trim / span, -1, 1); }

/* ---- adjustment log ---- */
static void log_event(td_t *t, td_action_t a, td_reason_t r, float before, float after) {
  uint32_t ms = t->run_start_ms && t->state >= TD_RUN ? t->now_ms - t->run_start_ms : 0;
  td_event_t *e = &t->event[t->event_seq % TD_EVENTS];
  *e = (td_event_t){++t->event_seq, (uint16_t)(ms > 65535 ? 65535 : ms), (uint8_t)a, (uint8_t)r, before, after};
}
/* Log a trim once it has moved a useful amount, at most ten times a second. */
static void log_move(td_t *t, td_action_t a, td_reason_t r, float value, float step) {
  if (t->now_ms - t->said_ms[a] < 100) return;
  if (absf(value - t->said[a]) < step && !(value == 0 && t->said[a] != 0)) return;
  log_event(t, a, r, t->said[a], value);
  t->said[a] = value;
  t->said_ms[a] = t->now_ms;
}

static void enter(td_t *t, td_state_t s, td_reason_t r) {
  td_state_t was = t->state;
  if (s == was) return;
  if (s == TD_RUN) {
    t->run_start_ms = t->now_ms;
    t->distance_ft = 0;
    t->lift_ms = 0;
    for (int k = 0; k < TD_PTS; k++) t->learn_sum[k] = t->learn_s[k] = 0;
  }
  if (s == TD_ARMED && was == TD_IDLE) t->run_start_ms = 0;
  t->state = s;
  log_event(t, TD_A_STATE, r, (float)was, (float)s);
}

static void set_fault(td_t *t, uint16_t bit, bool on) {
  if (on && !(t->faults & bit)) {
    int n = 0;
    while (!((bit >> n) & 1)) n++;
    log_event(t, TD_A_FAULT, (bit & TD_F_STOP) ? TD_R_PROTECT : TD_R_SENSOR, 0, (float)n);
  }
  if (on) t->faults |= bit;
  else t->faults &= (uint16_t)~bit;
}

/* ---- state: idle > armed > staged > run > coast ---- */
static void update_state(td_t *t, float dt_ms) {
  bool arm = td_valid(t, TD_CH_ARM) && t->ch[TD_CH_ARM] > 0.5f;
  bool brake = td_valid(t, TD_CH_TBRAKE) && t->ch[TD_CH_TBRAKE] > 0.5f;
  bool tps_ok = td_valid(t, TD_CH_TPS);
  float tps = tps_ok ? t->ch[TD_CH_TPS] : 0;

  /* A bouncing switch must not end a run, but a real disarm always does. */
  t->disarm_ms = arm ? 0 : t->disarm_ms + dt_ms;
  if (t->state != TD_IDLE && t->disarm_ms > 100) {
    enter(t, TD_IDLE, TD_R_DRIVER);
    t->faults = 0;
    for (int i = 0; i < 5; i++) t->fault_ms[i] = 0;
    return;
  }
  switch (t->state) {
    case TD_IDLE:
      if (arm) enter(t, TD_ARMED, TD_R_DRIVER);
      break;
    case TD_ARMED:
      if (P(LAUNCH_SRC) < 0.5f) {
        if (brake) enter(t, TD_STAGED, TD_R_DRIVER);
      } else if (td_valid(t, TD_CH_MPH) && t->ch[TD_CH_MPH] > 2 && tps >= P(LAUNCH_TPS)) {
        enter(t, TD_RUN, TD_R_DRIVER);
      }
      break;
    case TD_STAGED:
      /* Off the brake with the throttle down is a launch; otherwise the driver backed out. */
      if (!brake) enter(t, tps >= P(LAUNCH_TPS) ? TD_RUN : TD_ARMED, TD_R_DRIVER);
      break;
    case TD_RUN:
      t->lift_ms = tps_ok && tps < P(LAUNCH_TPS) * 0.5f ? t->lift_ms + dt_ms : 0;
      if (t->lift_ms > 250) enter(t, TD_COAST, TD_R_DRIVER);
      else if (t->distance_ft >= P(TRACK_FT) || td_run_s(t) > P(MAX_RUN_S)) enter(t, TD_COAST, TD_R_PLAN);
      break;
    case TD_COAST:
      break;  /* only disarming starts a new run */
  }
}

/* ---- sensors and engine protection ---- */
static void update_faults(td_t *t, float dt_ms) {
  bool active = t->state == TD_STAGED || t->state == TD_RUN;
  if (!active) return;  /* latched faults stay until disarm */
  bool run = t->state == TD_RUN;
  /* A cut speed-sensor wire reads zero, not "missing". The engine is turning
   * whenever the car is staged, and the driveshaft is once the car is moving. */
  bool rpm_ok = td_valid(t, TD_CH_RPM) && t->ch[TD_CH_RPM] > 300;
  bool ds_ok = td_valid(t, TD_CH_DS) &&
               !(td_valid(t, TD_CH_MPH) && t->ch[TD_CH_MPH] > 20 && t->ch[TD_CH_DS] < 100);
  bool map_ok = td_valid(t, TD_CH_MAP);
  bool lam_ok = td_valid(t, TD_CH_LAMBDA), tps_ok = td_valid(t, TD_CH_TPS);
  float rpm = t->ch[TD_CH_RPM], psi = td_boost_psi(t);

  set_fault(t, TD_F_LAMBDA, !lam_ok);
  set_fault(t, TD_F_DS, t->tune.param[TD_P_MODE] > 1.5f && t->ds_target > 0 && !ds_ok);
  set_fault(t, TD_F_MAP, !map_ok);
  set_fault(t, TD_F_SPEED, run && !td_valid(t, TD_CH_MPH));
  set_fault(t, TD_F_CLT, td_valid(t, TD_CH_CLT) && t->ch[TD_CH_CLT] > P(CLT_WARN));
  set_fault(t, TD_F_HANDBACK, !rpm_ok || !tps_ok);

  const bool bad[5] = {
    rpm_ok && rpm > 4000 && td_valid(t, TD_CH_OIL) && t->ch[TD_CH_OIL] < P(OIL_MIN),
    rpm_ok && rpm > 2500 && td_valid(t, TD_CH_FUEL) && t->ch[TD_CH_FUEL] - (map_ok ? maxf(psi, 0) : 0) < P(FUEL_MIN),
    run && lam_ok && map_ok && tps_ok && t->ch[TD_CH_TPS] > 80 && psi > P(LEAN_PSI) && t->ch[TD_CH_LAMBDA] > P(LEAN_MAX),
    map_ok && psi > P(BOOST_MAX),
    rpm_ok && rpm > P(RPM_MAX),
  };
  for (int i = 0; i < 5; i++) {
    t->fault_ms[i] = bad[i] ? t->fault_ms[i] + dt_ms : 0;
    if (t->fault_ms[i] >= P(PERSIST_MS)) set_fault(t, (uint16_t)(TD_F_OIL << i), true);
  }
}

/* ---- the four controls ---- */
static void control_fuel(td_t *t, float s, float dt, bool live) {
  float *trim = &t->out.fuel_pct;
  td_reason_t why = TD_R_PLAN;
  if (!live || P(FUEL_EN) < 0.5f) *trim = 0;
  else if (t->faults & TD_F_LAMBDA) { *trim = toward(*trim, 0, 5 * dt); why = TD_R_SENSOR; }
  else if (s >= P(FUEL_DELAY_S)) {
    float err = (t->ch[TD_CH_LAMBDA] / t->lambda_target - 1) * 100;  /* + is lean */
    /* Removing fuel is the risky direction, so it moves at a third of the speed. */
    if (absf(err) > P(FUEL_DEAD)) *trim += err * P(FUEL_GAIN) * (err > 0 ? 1 : 0.33f) * dt;
    *trim = clampf(*trim, -P(FUEL_CUT_MAX), P(FUEL_ADD_MAX));
    why = err > 0 ? TD_R_LEAN : TD_R_RICH;
    for (int k = TD_PTS - 1; k >= 0; k--)
      if (s >= t->tune.curve[TD_C_TIME][k]) { t->learn_sum[k] += *trim * dt; t->learn_s[k] += dt; break; }
  }
  log_move(t, TD_A_FUEL, why, *trim, 1);
}

/* Driveshaft rpm above the limit curve: 0 when there is grip. */
static float slip_rpm(const td_t *t, bool live) {
  if (!live || t->ds_target <= 0 || (t->faults & TD_F_DS)) return 0;
  return maxf(t->ch[TD_CH_DS] - t->ds_target - P(SLIP_DEAD), 0);
}

static void control_timing(td_t *t, float s, float dt, float slip) {
  if (P(TIMING_EN) < 0.5f) { t->retard = 0; t->out.timing_deg = 0; }
  else {
    float plan = clampf(curve(t, TD_C_RETARD, s), 0, P(RETARD_MAX));
    float want = clampf(slip * 0.01f * P(SLIP_GAIN), 0, P(RETARD_MAX) - plan);
    /* Pull fast to catch the tire, return slowly so it does not break loose again. */
    t->retard = toward(t->retard, want, (want > t->retard ? 400 : P(RETARD_BACK)) * dt);
    t->out.timing_deg = -clampf(t->retard + plan, 0, P(RETARD_MAX));
  }
  log_move(t, TD_A_TIMING, slip > 0 ? TD_R_SLIP : t->retard > 0 ? TD_R_GRIP : TD_R_PLAN, t->out.timing_deg, 1);
}

static void control_boost(td_t *t, float s, float dt, bool live, float slip) {
  td_reason_t why = TD_R_PLAN;
  float duty = 0;
  t->boost_target = curve(t, TD_C_BOOST, s);
  if (P(BOOST_EN) < 0.5f || (t->faults & TD_F_MAP)) {
    t->boost_i = 0;
    if (t->faults & TD_F_MAP) why = TD_R_SENSOR;
  } else {
    duty = curve(t, TD_C_DUTY, s);
    if (live) {
      t->boost_target = maxf(t->boost_target - slip * 0.01f * P(BOOST_SLIP), 0);
      float err = t->boost_target - td_boost_psi(t);
      float raw = duty + P(BOOST_KP) * err + t->boost_i;
      /* The integral only trims small errors, and holds while the output is at
       * its limit. Otherwise it winds up during spool and overshoots. */
      if (absf(err) < 3 && (raw < P(BOOST_DUTY_MAX) || err < 0) && (raw > 0 || err > 0))
        t->boost_i = clampf(t->boost_i + P(BOOST_KI) * err * dt, -30, 30);
      duty += P(BOOST_KP) * err + t->boost_i;
      why = slip > 0 ? TD_R_SLIP : err > 0 ? TD_R_LOW : TD_R_HIGH;
    }
    duty = clampf(duty, 0, P(BOOST_DUTY_MAX));
  }
  t->out.boost_duty = duty;
  log_move(t, TD_A_BOOST, why, duty, 8);
}

static void control_n2o(td_t *t, float s, bool live, float slip) {
  float rpm = t->ch[TD_CH_RPM];
  /* Every condition must hold on every pass, or the nitrous is off now. */
  bool ok = P(N2O_EN) > 0.5f && t->state == TD_RUN && rpm >= P(N2O_RPM_MIN) && rpm <= P(N2O_RPM_MAX) &&
            t->ch[TD_CH_TPS] >= P(N2O_TPS) && td_valid(t, TD_CH_FUEL) && !(t->faults & (TD_F_MAP | TD_F_LAMBDA));
  float duty = ok ? curve(t, TD_C_N2O, s) : 0;
  if (live && ok) duty *= 1 - clampf(slip * 0.002f, 0, 1);
  t->out.n2o_duty = duty;
  t->out.n2o_arm = ok && duty > 0;
  log_move(t, TD_A_N2O, !ok ? TD_R_PROTECT : slip > 0 ? TD_R_SLIP : TD_R_PLAN, duty, 10);
}

/* Everything to its harmless value. 'keep_rich' holds fuel that was added. */
static void hand_back(td_t *t, td_reason_t why, bool keep_rich) {
  t->out.fuel_pct = keep_rich ? maxf(t->out.fuel_pct, 0) : 0;
  t->out.timing_deg = 0;
  t->out.boost_duty = t->out.n2o_duty = 0;
  t->out.n2o_arm = false;
  t->retard = t->boost_i = 0;
  log_move(t, TD_A_FUEL, why, t->out.fuel_pct, 1);
  log_move(t, TD_A_TIMING, why, 0, 1);
  log_move(t, TD_A_BOOST, why, 0, 8);
  log_move(t, TD_A_N2O, why, 0, 10);
}

const td_out_t *td_step(td_t *t, uint32_t now_ms) {
  uint32_t gap = t->started ? now_ms - t->now_ms : 0;
  t->started = true;
  t->now_ms = now_ms;
  float dt_ms = gap > 50 ? 50 : (float)gap, dt = dt_ms * 0.001f;

  update_state(t, dt_ms);
  float s = td_run_s(t);
  if (t->state == TD_RUN && td_valid(t, TD_CH_MPH)) t->distance_ft += t->ch[TD_CH_MPH] * 1.46667f * dt;

  int mode = (int)(P(MODE) + 0.5f);
  bool active = t->state == TD_STAGED || t->state == TD_RUN;
  bool live = mode == TD_LIVE && t->state == TD_RUN;
  t->lambda_target = curve(t, TD_C_LAMBDA, s);
  t->ds_target = t->state == TD_RUN ? curve(t, TD_C_DS, s) : 0;
  update_faults(t, dt_ms);

  bool stop = (t->faults & TD_F_STOP) != 0;
  if (!active || mode == TD_LOG_ONLY || stop || (t->faults & TD_F_HANDBACK)) {
    t->boost_target = active ? curve(t, TD_C_BOOST, s) : 0;
    hand_back(t, stop ? TD_R_PROTECT : (t->faults & TD_F_HANDBACK) ? TD_R_SENSOR : TD_R_PLAN, stop && active);
  } else {
    float slip = slip_rpm(t, live);
    control_fuel(t, s, dt, live);
    control_timing(t, s, dt, slip);
    control_boost(t, s, dt, mode == TD_LIVE, slip);
    control_n2o(t, s, live, slip);
  }
  /* Log-only mode never touches the engine, even to stop it. */
  t->out.engine_stop = stop && mode != TD_LOG_ONLY;
  t->out.warn_light = t->faults != 0;
  t->out.shift_light = td_valid(t, TD_CH_RPM) && t->ch[TD_CH_RPM] >= P(SHIFT_RPM);
  return &t->out;
}
