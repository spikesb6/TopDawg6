#include "td_bridge.h"

typedef struct { char *p, *end; bool full; } out_t;
static void put(out_t *o, const char *s) {
  while (*s) { if (o->p >= o->end) { o->full = true; return; } *o->p++ = *s++; }
}
static void put_u(out_t *o, uint32_t v) {
  char b[11]; int i = 10; b[10] = 0;
  do { b[--i] = (char)('0' + v % 10); v /= 10; } while (v);
  put(o, b + i);
}
/* Up to four decimals, trailing zeros dropped. */
static void put_f(out_t *o, float f) {
  if (f - f != 0.0f) { put(o, "null"); return; }
  double v = f;
  if (v < 0) { v = -v; if (v >= 0.00005) put(o, "-"); }
  if (v > 4e9) v = 4e9;
  uint32_t whole = (uint32_t)v, part = (uint32_t)((v - whole) * 10000 + 0.5);
  if (part >= 10000) { whole++; part -= 10000; }
  put_u(o, whole);
  if (!part) return;
  char b[6] = {'.', (char)('0' + part / 1000), (char)('0' + part / 100 % 10), (char)('0' + part / 10 % 10), (char)('0' + part % 10), 0};
  for (int i = 4; b[i] == '0'; i--) b[i] = 0;
  put(o, b);
}
static int done(out_t *o, char *buf) {
  if (o->full || o->p >= o->end) { *buf = 0; return 0; }
  *o->p = 0;
  return (int)(o->p - buf);
}
#define BEGIN out_t oo = {buf, buf + size - 1, false}, *o = &oo
#define KV(name, v) do { put(o, ",\"" name "\":"); put_f(o, (float)(v)); } while (0)

int tb_meta(char *buf, int size) {
  BEGIN;
  static const struct { const char *id, *label, *unit; float lo, hi; } C[] = {
#define X(id, label, unit, lo, hi, tmo) {#id, label, unit, (float)(lo), (float)(hi)},
    TD_CHANNELS(X)
#undef X
  };
  static const struct { const char *id, *group, *label, *unit; float lo, hi, def; } PR[] = {
#define X(id, group, label, unit, lo, hi, def) {#id, group, label, unit, (float)(lo), (float)(hi), (float)(def)},
    TD_PARAMS(X)
#undef X
  };
  static const struct { const char *id, *label, *unit; float lo, hi; } CU[] = {
#define X(id, label, unit, lo, hi, ...) {#id, label, unit, (float)(lo), (float)(hi)},
    TD_CURVES(X)
#undef X
  };
#define NAMES(r) put(o, i ? ",{\"id\":\"" : "{\"id\":\""); put(o, (r).id); put(o, "\",\"label\":\""); put(o, (r).label); \
  put(o, "\",\"unit\":\""); put(o, (r).unit); put(o, "\""); KV("min", (r).lo); KV("max", (r).hi)
  put(o, "{\"channels\":[");
  for (int i = 0; i < TD_CH_COUNT; i++) { NAMES(C[i]); put(o, "}"); }
  put(o, "],\"params\":[");
  for (int i = 0; i < TD_P_COUNT; i++) {
    NAMES(PR[i]); KV("def", PR[i].def);
    put(o, ",\"group\":\""); put(o, PR[i].group); put(o, "\"}");
  }
  put(o, "],\"curves\":[");
  for (int i = 0; i < TD_C_COUNT; i++) { NAMES(CU[i]); put(o, "}"); }
  put(o, "]}");
  return done(o, buf);
}

int tb_frame(const td_t *t, uint32_t since, char *buf, int size) {
  BEGIN;
  put(o, "{\"ms\":"); put_u(o, t->now_ms);
  KV("state", t->state); KV("mode", t->tune.param[TD_P_MODE]); KV("faults", t->faults);
  KV("t", td_run_s(t)); KV("dist", t->distance_ft);
  KV("fuel", t->out.fuel_pct); KV("timing", t->out.timing_deg); KV("duty", t->out.boost_duty); KV("n2o", t->out.n2o_duty);
  KV("n2oArm", t->out.n2o_arm); KV("stop", t->out.engine_stop); KV("shift", t->out.shift_light); KV("warn", t->out.warn_light);
  KV("boostTarget", t->boost_target); KV("lambdaTarget", t->lambda_target); KV("dsLimit", t->ds_target);
  put(o, ",\"boost\":");
  if (td_valid(t, TD_CH_MAP)) put_f(o, td_boost_psi(t)); else put(o, "null");
  put(o, ",\"ch\":[");
  for (int c = 0; c < TD_CH_COUNT; c++) {
    if (c) put(o, ",");
    if (td_valid(t, (td_channel_t)c)) put_f(o, t->ch[c]); else put(o, "null");
  }
  put(o, "],\"learn\":[");
  for (int k = 0; k < TD_PTS; k++) { if (k) put(o, ","); put_f(o, td_learned(t, k)); }
  put(o, "],\"seq\":"); put_u(o, t->event_seq);
  put(o, ",\"events\":[");
  uint32_t have = t->event_seq < TD_EVENTS ? t->event_seq : TD_EVENTS;
  uint32_t want = since > t->event_seq ? have : t->event_seq - since;  /* a restarted box counts from zero */
  if (want > have) want = have;
  for (uint32_t i = 0; i < want; i++) {
    const td_event_t *e = &t->event[(t->event_seq - want + i) % TD_EVENTS];
    put(o, i ? ",[" : "["); put_u(o, e->seq); put(o, ","); put_u(o, e->t_ms); put(o, ","); put_u(o, e->action);
    put(o, ","); put_u(o, e->reason); put(o, ","); put_f(o, e->before); put(o, ","); put_f(o, e->after); put(o, "]");
  }
  put(o, "]}");
  return done(o, buf);
}

int tb_tune_json(const td_t *t, char *buf, int size) {
  BEGIN;
  put(o, "{\"param\":[");
  for (int i = 0; i < TD_P_COUNT; i++) { if (i) put(o, ","); put_f(o, t->tune.param[i]); }
  put(o, "],\"curve\":[");
  for (int c = 0; c < TD_C_COUNT; c++) {
    put(o, c ? ",[" : "[");
    for (int k = 0; k < TD_PTS; k++) { if (k) put(o, ","); put_f(o, t->tune.curve[c][k]); }
    put(o, "]");
  }
  put(o, "]}");
  return done(o, buf);
}

int tb_slip(const sim_t *s, char *buf, int size) {
  BEGIN;
  put(o, "{\"start\":"); put_f(o, s->t0);
  KV("s60", s->slip60); KV("s330", s->slip330); KV("s660", s->slip660); KV("mph660", s->mph660);
  KV("s1000", s->slip1000); KV("s1320", s->slip1320); KV("mph1320", s->mph1320); KV("stopped", s->stopped);
  put(o, "}");
  return done(o, buf);
}

/* ---- tune files ---- */
static const char *const PNAME[] = {
#define X(id, ...) #id,
  TD_PARAMS(X)
#undef X
};
static const char *const CNAME[] = {
#define X(id, ...) #id,
  TD_CURVES(X)
#undef X
};
static const char *const CHNAME[] = {
#define X(id, ...) #id,
  TD_CHANNELS(X)
#undef X
};

int tb_tune_save(const td_tune_t *n, char *buf, int size) {
  BEGIN;
  put(o, "topdawg-tune 1\n");
  for (int i = 0; i < TD_P_COUNT; i++) { put(o, PNAME[i]); put(o, " "); put_f(o, n->param[i]); put(o, "\n"); }
  for (int c = 0; c < TD_C_COUNT; c++) {
    put(o, "curve "); put(o, CNAME[c]);
    for (int k = 0; k < TD_PTS; k++) { put(o, " "); put_f(o, n->curve[c][k]); }
    put(o, "\n");
  }
  return done(o, buf);
}

static bool space(char c) { return c == ' ' || c == '\t' || c == '\r' || c == ','; }
static bool eol(char c) { return c == 0 || c == '\n' || c == '#'; }
static const char *skip(const char *p) { while (space(*p)) p++; return p; }
/* Match one whole word; returns the text after it, or 0. */
static const char *word(const char *p, const char *w) {
  p = skip(p);
  while (*w) if (*p++ != *w++) return 0;
  return space(*p) || eol(*p) ? p : 0;
}
static const char *number(const char *p, float *v) {
  p = skip(p);
  double x = 0, scale = 1; bool neg = false, any = false;
  if (*p == '-') { neg = true; p++; }
  if (p[0] == '0' && p[1] == 'x') {
    for (p += 2;; p++) {
      int d = *p >= '0' && *p <= '9' ? *p - '0' : *p >= 'a' && *p <= 'f' ? *p - 'a' + 10 : *p >= 'A' && *p <= 'F' ? *p - 'A' + 10 : -1;
      if (d < 0) break;
      x = x * 16 + d; any = true;
    }
  } else {
    for (; *p >= '0' && *p <= '9'; p++) { x = x * 10 + (*p - '0'); any = true; }
    if (*p == '.') for (p++; *p >= '0' && *p <= '9'; p++) { scale /= 10; x += (*p - '0') * scale; any = true; }
  }
  if (!any || !(space(*p) || eol(*p))) return 0;
  *v = (float)(neg ? -x : x);
  return p;
}
static const char *find(const char *p, const char *const *names, int n, int *at) {
  for (int i = 0; i < n; i++) { const char *q = word(p, names[i]); if (q) { *at = i; return q; } }
  return 0;
}
static const char *next_line(const char *p) { while (*p && *p != '\n') p++; return *p ? p + 1 : p; }

int tb_tune_load(const char *text, td_tune_t *tune) {
  td_tune_t n;
  td_defaults(&n);
  int line = 0;
  bool head = false;
  for (const char *p = text; *p; p = next_line(p)) {
    line++;
    const char *q = skip(p);
    int at;
    if (eol(*q)) continue;
    if (!head) {
      float v = 0;
      q = word(q, "topdawg-tune");
      if (!q || !(q = number(q, &v)) || v != 1) return line;
      head = true;
    } else if (word(q, "curve")) {
      q = find(word(q, "curve"), CNAME, TD_C_COUNT, &at);
      for (int k = 0; q && k < TD_PTS; k++) q = number(q, &n.curve[at][k]);
    } else {
      q = find(q, PNAME, TD_P_COUNT, &at);
      if (q) q = number(q, &n.param[at]);
    }
    if (!q || !eol(*skip(q))) return line;
  }
  /* Let the core judge the ranges, so there is one set of rules. */
  static td_t judge;
  td_init(&judge);
  if (!head || !td_set_tune(&judge, &n)) return line ? line : 1;
  *tune = n;
  return 0;
}

/* One signal per line:  can-id channel start bytes be|le u|s scale offset */
int tb_map_load(const char *text, td_canmap_t *map, int max, int *rows) {
  static const char *const END[] = {"be", "le"}, *const SGN[] = {"u", "s"};
  int line = 0, n = 0;
  for (int pass = 0; pass < 2; pass++) {  /* check it all, then store it all */
    line = n = 0;
    for (const char *p = text; *p; p = next_line(p)) {
      line++;
      const char *q = skip(p);
      if (eol(*q)) continue;
      float id, start, bytes, scale, off;
      int ch, le, sg;
      if (!(q = number(q, &id)) || !(q = find(q, CHNAME, TD_CH_COUNT, &ch)) || !(q = number(q, &start)) ||
          !(q = number(q, &bytes)) || !(q = find(q, END, 2, &le)) || !(q = find(q, SGN, 2, &sg)) ||
          !(q = number(q, &scale)) || !(q = number(q, &off)) || !eol(*skip(q))) return line;
      if (n >= max || id < 0 || id > 0x7FF || (bytes != 1 && bytes != 2) || start < 0 || start + bytes > 8) return line;
      if (pass) map[n] = (td_canmap_t){(uint32_t)id, (uint8_t)ch, (uint8_t)start, (uint8_t)bytes, le, sg, scale, off};
      n++;
    }
  }
  *rows = n;
  return 0;
}
