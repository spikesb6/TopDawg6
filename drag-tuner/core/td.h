/* TopDawg Track Tuner - control core.
 *
 * Plain C99: no heap, no OS, no libm, no globals. One td_t per car. The same
 * file runs in the control box, in the PC program and in the browser.
 *
 * The core never fires an injector or a coil. It sends small, bounded trims to
 * the engine's own ECU and drives the boost and nitrous outputs. With the core
 * off, stalled or unplugged, the ECU must see "no trim".
 */
#ifndef TD_H
#define TD_H
#include <stdint.h>
#include <stdbool.h>

#define TD_PTS 8      /* points in every time curve */
#define TD_EVENTS 64  /* adjustments kept per run */

/* X(id, label, unit, lowest valid, highest valid, timeout ms)
 * A reading outside its range, or older than its timeout, is not used. */
#define TD_CHANNELS(X) \
  X(RPM,    "Engine",            "rpm",    0, 14000, 100) \
  X(MAP,    "Manifold pressure", "kPa",   10,   650, 100) \
  X(TPS,    "Throttle",          "%",     -5,   105, 100) \
  X(LAMBDA, "Lambda",            "λ",   0.55,  1.60, 200) \
  X(DS,     "Driveshaft",        "rpm",    0, 12000, 100) \
  X(MPH,    "Front wheel speed", "mph",    0,   330, 200) \
  X(OIL,    "Oil pressure",      "psi",    0,   200, 300) \
  X(FUEL,   "Fuel pressure",     "psi",    0,   250, 300) \
  X(CLT,    "Coolant",           "°F",   -40,   300, 2000) \
  X(IAT,    "Intake air",        "°F",   -40,   400, 2000) \
  X(BATT,   "Battery",           "V",      6,    20, 1000) \
  X(TBRAKE, "Trans brake",       "",       0,     1, 200) \
  X(ARM,    "Arm switch",        "",       0,     1, 200)

typedef enum {
#define X(id, ...) TD_CH_##id,
  TD_CHANNELS(X)
#undef X
  TD_CH_COUNT
} td_channel_t;

/* X(id, group, label, unit, min, max, default) */
#define TD_PARAMS(X) \
  X(MODE,         "Mode", "Tuner mode (0 log only, 1 timed curves, 2 live correction)", "", 0, 2, 0) \
  X(LAUNCH_SRC,   "Mode", "Launch trigger (0 trans brake, 1 front wheel speed)", "", 0, 1, 0) \
  X(LAUNCH_TPS,   "Mode", "Throttle that counts as a run", "%", 20, 95, 60) \
  X(TRACK_FT,     "Mode", "Track length", "ft", 330, 5280, 1320) \
  X(MAX_RUN_S,    "Mode", "Longest run before hand-back", "s", 3, 60, 15) \
  X(FUEL_EN,      "Fuel", "Fuel trim on", "", 0, 1, 1) \
  X(FUEL_GAIN,    "Fuel", "Correction speed", "%/s per %", 0, 10, 3) \
  X(FUEL_DEAD,    "Fuel", "Ignore errors under", "%", 0, 5, 1) \
  X(FUEL_ADD_MAX, "Fuel", "Most fuel it may add", "%", 0, 20, 10) \
  X(FUEL_CUT_MAX, "Fuel", "Most fuel it may remove", "%", 0, 10, 3) \
  X(FUEL_DELAY_S, "Fuel", "Wait after launch", "s", 0, 3, 0.4) \
  X(TIMING_EN,    "Timing", "Timing trim on", "", 0, 1, 1) \
  X(SLIP_DEAD,    "Timing", "Driveshaft over target before it acts", "rpm", 0, 1000, 80) \
  X(SLIP_GAIN,    "Timing", "Timing pulled", "deg per 100 rpm", 0, 10, 3) \
  X(RETARD_MAX,   "Timing", "Most timing it may pull", "deg", 0, 25, 12) \
  X(RETARD_BACK,  "Timing", "Timing return rate", "deg/s", 5, 200, 30) \
  X(BOOST_EN,     "Boost", "Boost control on", "", 0, 1, 1) \
  X(BOOST_KP,     "Boost", "Proportional gain", "% per psi", 0, 20, 3) \
  X(BOOST_KI,     "Boost", "Integral gain", "%/s per psi", 0, 40, 6) \
  X(BOOST_DUTY_MAX,"Boost","Highest solenoid duty", "%", 0, 100, 90) \
  X(BOOST_SLIP,   "Boost", "Boost target cut on wheelspin", "psi per 100 rpm", 0, 5, 1) \
  X(N2O_EN,       "Nitrous", "Nitrous control on", "", 0, 1, 0) \
  X(N2O_RPM_MIN,  "Nitrous", "Lowest engine speed", "rpm", 1500, 9000, 3500) \
  X(N2O_RPM_MAX,  "Nitrous", "Highest engine speed", "rpm", 3000, 12000, 7200) \
  X(N2O_TPS,      "Nitrous", "Lowest throttle", "%", 70, 100, 90) \
  X(SHIFT_RPM,    "Engine protection", "Shift light", "rpm", 2000, 13000, 7200) \
  X(RPM_MAX,      "Engine protection", "Over-speed stop (set above the ECU limiter)", "rpm", 3000, 13500, 8200) \
  X(OIL_MIN,      "Engine protection", "Lowest oil pressure above 4,000 rpm", "psi", 0, 100, 30) \
  X(FUEL_MIN,     "Engine protection", "Lowest fuel pressure above boost", "psi", 0, 100, 45) \
  X(LEAN_MAX,     "Engine protection", "Leanest lambda under load", "λ", 0.7, 1.2, 0.95) \
  X(LEAN_PSI,     "Engine protection", "Boost where the lean stop starts", "psi", -15, 40, 5) \
  X(BOOST_MAX,    "Engine protection", "Over-boost stop", "psi", 0, 80, 28) \
  X(CLT_WARN,     "Engine protection", "Coolant warning", "°F", 150, 280, 220) \
  X(PERSIST_MS,   "Engine protection", "Fault must last", "ms", 20, 500, 120)

typedef enum {
#define X(id, ...) TD_P_##id,
  TD_PARAMS(X)
#undef X
  TD_P_COUNT
} td_param_t;

/* Curves: 8 values against the shared run-time points in TIME.
 * X(id, label, unit, min, max, eight defaults) */
#define TD_CURVES(X) \
  X(TIME,   "Run time",                    "s",   0,    60, 0, 0.5, 1, 1.5, 2.5, 4, 6, 9) \
  X(LAMBDA, "Target lambda",               "λ", 0.7,   1.0, .80, .80, .80, .80, .80, .80, .80, .80) \
  X(DS,     "Driveshaft limit (0 = off)",  "rpm", 0, 12000, 0, 0, 0, 0, 0, 0, 0, 0) \
  X(RETARD, "Planned timing pull",         "deg", 0,    20, 0, 0, 0, 0, 0, 0, 0, 0) \
  X(BOOST,  "Target boost",                "psi", 0,    80, 0, 0, 0, 0, 0, 0, 0, 0) \
  X(DUTY,   "Base boost duty",             "%",   0,   100, 0, 0, 0, 0, 0, 0, 0, 0) \
  X(N2O,    "Nitrous flow",                "%",   0,   100, 0, 0, 0, 0, 0, 0, 0, 0)

typedef enum {
#define X(id, ...) TD_C_##id,
  TD_CURVES(X)
#undef X
  TD_C_COUNT
} td_curve_t;

typedef enum { TD_LOG_ONLY, TD_TIMED, TD_LIVE } td_mode_t;
typedef enum { TD_IDLE, TD_ARMED, TD_STAGED, TD_RUN, TD_COAST } td_state_t;

/* Warnings leave the run alone. STOP faults latch until the car is disarmed. */
enum {
  TD_F_LAMBDA   = 1 << 0,  /* warning: fuel trim eases back to zero   */
  TD_F_DS       = 1 << 1,  /* warning: slip control off               */
  TD_F_MAP      = 1 << 2,  /* warning: boost duty to zero, nitrous off */
  TD_F_SPEED    = 1 << 3,  /* warning: distance not available         */
  TD_F_CLT      = 1 << 4,  /* warning: hot                            */
  TD_F_HANDBACK = 1 << 5,  /* rpm or throttle lost: every trim to zero */
  TD_F_OIL      = 1 << 8,
  TD_F_FUEL     = 1 << 9,
  TD_F_LEAN     = 1 << 10,
  TD_F_OVERBOOST= 1 << 11,
  TD_F_OVERREV  = 1 << 12,
  TD_F_STOP     = 0x1F00
};

typedef enum { TD_A_STATE, TD_A_FUEL, TD_A_TIMING, TD_A_BOOST, TD_A_N2O, TD_A_FAULT } td_action_t;
typedef enum { TD_R_PLAN, TD_R_LEAN, TD_R_RICH, TD_R_SLIP, TD_R_GRIP, TD_R_LOW, TD_R_HIGH,
               TD_R_SENSOR, TD_R_PROTECT, TD_R_DRIVER } td_reason_t;

typedef struct {
  uint32_t seq;        /* counts up for the life of the core */
  uint16_t t_ms;       /* run time */
  uint8_t action, reason;
  float before, after; /* for TD_A_FAULT, after = the fault bit number */
} td_event_t;

typedef struct {
  float fuel_pct;      /* + adds fuel */
  float timing_deg;    /* never above zero */
  float boost_duty;    /* 0 leaves the wastegate at spring pressure */
  float n2o_duty;
  bool n2o_arm;
  bool engine_stop;    /* asks the ECU to cut the engine */
  bool shift_light, warn_light;
} td_out_t;

typedef struct {
  float param[TD_P_COUNT];
  float curve[TD_C_COUNT][TD_PTS];
} td_tune_t;

typedef struct {
  td_tune_t tune;
  float ch[TD_CH_COUNT];
  uint32_t ch_ms[TD_CH_COUNT];
  bool ch_seen[TD_CH_COUNT];
  uint32_t now_ms, run_start_ms;
  bool started;
  td_state_t state;
  uint16_t faults;
  float distance_ft, boost_target, ds_target, lambda_target;
  float retard, boost_i;
  float fault_ms[5], disarm_ms, lift_ms;
  td_out_t out;
  float said[TD_A_FAULT];     /* last value logged for each action */
  uint32_t said_ms[TD_A_FAULT];
  td_event_t event[TD_EVENTS];
  uint32_t event_seq;
  float learn_sum[TD_PTS], learn_s[TD_PTS];
} td_t;

void td_init(td_t *t);
void td_defaults(td_tune_t *tune);

/* Feed one reading. Call it as each sensor or CAN message arrives. */
void td_input(td_t *t, td_channel_t ch, float value, uint32_t now_ms);
bool td_valid(const td_t *t, td_channel_t ch);

/* Run the control loop. Call every 5 ms (1 to 20 ms is fine). */
const td_out_t *td_step(td_t *t, uint32_t now_ms);

/* Tune changes are clamped to range, and refused from ARMED until disarmed.
 * They return false when refused. Curve times must stay in rising order. */
bool td_set_param(td_t *t, int id, float value);
bool td_set_curve(td_t *t, int id, int point, float value);
/* Replace the whole tune in one go (loading a profile). */
bool td_set_tune(td_t *t, const td_tune_t *tune);
bool td_locked(const td_t *t);

float td_boost_psi(const td_t *t);
float td_run_s(const td_t *t);

/* Average fuel trim near each time point of the last run, in percent. Move
 * the ECU's base fuel table by this much and the next run needs less help. */
float td_learned(const td_t *t, int point);

/* 0-5 V trim outputs for ECUs with no usable CAN input.
 * 2.5 V = no change; 0.5-4.5 V = full range. The ECU must treat anything
 * below 0.25 V or above 4.75 V as "no change", so a dead box or a cut or
 * shorted wire does nothing. */
#define TD_FUEL_SPAN 20.0f    /* percent at 0.5 V / 4.5 V */
#define TD_TIMING_SPAN 25.0f  /* degrees at 0.5 V / 4.5 V */
float td_trim_volts(float trim, float span);

const char *td_param_label(int id);
#endif
