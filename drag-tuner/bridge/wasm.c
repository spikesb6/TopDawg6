/* The browser build: the real control core plus the simulated car. */
#include "td_bridge.h"
#include <stddef.h>
#define EXPORT(name) __attribute__((export_name(#name))) name

void *memset(void *d, int c, size_t n) { unsigned char *p = d; while (n--) *p++ = (unsigned char)c; return d; }
void *memcpy(void *d, const void *s, size_t n) { unsigned char *p = d; const unsigned char *q = s; while (n--) *p++ = *q++; return d; }

static td_t T;
static sim_t S;
static char BUF[65536];

char *EXPORT(buf)(void) { return BUF; }
int EXPORT(buf_size)(void) { return sizeof BUF; }
/* A fresh car and core. reset_tune loads that car's own starting tune. */
void EXPORT(start)(int car, int scene, int reset_tune) {
  td_tune_t n = T.tune;
  if (reset_tune) sim_tune(&n, (sim_car_t)car);
  td_init(&T);
  td_set_tune(&T, &n);
  sim_init(&S, (sim_car_t)car, (sim_scene_t)scene);
}
void EXPORT(step)(int n) { while (n-- > 0) { sim_step(&S, &T); td_step(&T, S.ms); } }
int EXPORT(set)(int curve, int id, float v) { return curve < 0 ? td_set_param(&T, id, v) : td_set_curve(&T, curve, id, v); }
int EXPORT(meta)(void) { return tb_meta(BUF, sizeof BUF); }
int EXPORT(frame)(uint32_t since) { return tb_frame(&T, since, BUF, sizeof BUF); }
int EXPORT(tune)(void) { return tb_tune_json(&T, BUF, sizeof BUF); }
int EXPORT(slip)(void) { return tb_slip(&S, BUF, sizeof BUF); }
int EXPORT(save)(void) { return tb_tune_save(&T.tune, BUF, sizeof BUF); }
/* Text to load is written into the buffer first. 0 = good, -1 = locked, else the bad line. */
int EXPORT(load)(void) {
  td_tune_t n;
  BUF[sizeof BUF - 1] = 0;
  int bad = tb_tune_load(BUF, &n);
  return bad ? bad : td_set_tune(&T, &n) ? 0 : -1;
}
