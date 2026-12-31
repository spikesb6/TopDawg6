#include "td_can.h"

static void put16(uint8_t *d, float v, float scale, bool sgn) {
  float x = v * scale;
  float lo = sgn ? -32768.0f : 0.0f, hi = sgn ? 32767.0f : 65535.0f;
  x = !(x >= lo) ? lo : x > hi ? hi : x;  /* NaN goes to the low end */
  int32_t i = (int32_t)(x + (x < 0 ? -0.5f : 0.5f));
  d[0] = (uint8_t)((uint32_t)i >> 8);
  d[1] = (uint8_t)i;
}
static float u16(const uint8_t *d, float scale) { return (float)((d[0] << 8) | d[1]) / scale; }
static float s16(const uint8_t *d, float scale) { return (float)(int16_t)((d[0] << 8) | d[1]) / scale; }

int td_can_input(td_t *t, const td_canmap_t *map, int rows, const td_frame_t *f, uint32_t now_ms) {
  int used = 0;
  for (int i = 0; i < rows; i++) {
    const td_canmap_t *m = &map[i];
    if (m->id != f->id || m->bytes < 1 || m->bytes > 2 || m->start + m->bytes > f->len || f->len > 8) continue;
    const uint8_t *d = &f->data[m->start];
    int32_t raw = m->bytes == 1 ? d[0] : m->little_endian ? d[0] | (d[1] << 8) : (d[0] << 8) | d[1];
    if (m->is_signed) raw = m->bytes == 1 ? (int8_t)raw : (int16_t)raw;
    td_input(t, (td_channel_t)m->ch, (float)raw * m->scale + m->offset, now_ms);
    used++;
  }
  return used;
}

/* Which channel sits in which live frame, and at what resolution. */
static const struct { uint8_t frame, at, ch, sgn; float scale; } LIVE[] = {
  {1, 0, TD_CH_RPM, 0, 1},    {1, 2, TD_CH_MAP, 0, 10}, {1, 4, TD_CH_TPS, 1, 10},  {1, 6, TD_CH_LAMBDA, 0, 1000},
  {2, 0, TD_CH_DS, 0, 1},     {2, 2, TD_CH_MPH, 0, 10}, {2, 4, TD_CH_OIL, 0, 10},  {2, 6, TD_CH_FUEL, 0, 10},
  {3, 0, TD_CH_CLT, 1, 10},   {3, 2, TD_CH_IAT, 1, 10}, {3, 4, TD_CH_BATT, 0, 100},
};
#define LIVE_N ((int)(sizeof LIVE / sizeof LIVE[0]))

void td_can_live(const td_t *t, td_frame_t out[TD_CAN_LIVE_FRAMES]) {
  for (int i = 0; i < TD_CAN_LIVE_FRAMES; i++) out[i] = (td_frame_t){TD_CAN_BASE + (uint32_t)i, 8, {0}};
  uint8_t *d = out[0].data;
  d[0] = (uint8_t)t->state;
  d[1] = (uint8_t)t->tune.param[TD_P_MODE];
  d[2] = (uint8_t)(t->faults >> 8);
  d[3] = (uint8_t)t->faults;
  put16(d + 4, td_run_s(t), 1000, false);
  put16(d + 6, t->distance_ft, 1, false);

  uint16_t valid = 0;
  for (int c = 0; c < TD_CH_COUNT; c++) if (td_valid(t, (td_channel_t)c)) valid |= (uint16_t)(1 << c);
  for (int i = 0; i < LIVE_N; i++)
    if (valid >> LIVE[i].ch & 1) put16(&out[LIVE[i].frame].data[LIVE[i].at], t->ch[LIVE[i].ch], LIVE[i].scale, LIVE[i].sgn);
  out[3].data[6] = (uint8_t)(valid >> 8);
  out[3].data[7] = (uint8_t)valid;

  d = out[4].data;
  put16(d, t->out.fuel_pct, 100, true);
  put16(d + 2, t->out.timing_deg, 100, true);
  put16(d + 4, t->out.boost_duty, 100, false);
  put16(d + 6, t->out.n2o_duty, 100, false);
  d = out[5].data;
  put16(d, t->boost_target, 100, false);
  put16(d + 2, t->lambda_target, 1000, false);
  put16(d + 4, t->ds_target, 1, false);
  d[6] = (uint8_t)(t->out.n2o_arm | t->out.engine_stop << 1 | t->out.shift_light << 2 | t->out.warn_light << 3 |
                   (t->ch[TD_CH_TBRAKE] > 0.5f) << 4 | (t->ch[TD_CH_ARM] > 0.5f) << 5);
}

td_frame_t td_can_event(const td_event_t *e) {
  td_frame_t f = {TD_CAN_EVENT, 8, {0}};
  f.data[0] = (uint8_t)(e->action << 4 | e->reason);
  f.data[1] = (uint8_t)e->seq;
  f.data[2] = (uint8_t)(e->t_ms >> 8);
  f.data[3] = (uint8_t)e->t_ms;
  put16(f.data + 4, e->before, 100, true);
  put16(f.data + 6, e->after, 100, true);
  return f;
}

bool td_can_mirror(td_t *v, const td_frame_t *f, uint32_t now_ms) {
  const uint8_t *d = f->data;
  if (f->len != 8 || f->id < TD_CAN_BASE || f->id > TD_CAN_EVENT) return false;
  int n = (int)(f->id - TD_CAN_BASE);
  v->now_ms = now_ms;
  if (n == 0) {
    if (d[0] > TD_COAST || d[1] > TD_LIVE) return false;
    v->state = (td_state_t)d[0];
    v->tune.param[TD_P_MODE] = d[1];
    v->faults = (uint16_t)(d[2] << 8 | d[3]);
    v->run_start_ms = now_ms - (uint32_t)(d[4] << 8 | d[5]);
    v->distance_ft = u16(d + 6, 1);
  } else if (n <= 3) {
    for (int i = 0; i < LIVE_N; i++)
      if (LIVE[i].frame == n) v->ch[LIVE[i].ch] = (LIVE[i].sgn ? s16 : u16)(d + LIVE[i].at, LIVE[i].scale);
    if (n == 3)
      for (int c = 0; c < TD_CH_COUNT; c++) {
        v->ch_seen[c] = (d[6] << 8 | d[7]) >> c & 1;
        v->ch_ms[c] = now_ms;
      }
  } else if (n == 4) {
    v->out.fuel_pct = s16(d, 100);
    v->out.timing_deg = s16(d + 2, 100);
    v->out.boost_duty = u16(d + 4, 100);
    v->out.n2o_duty = u16(d + 6, 100);
  } else if (n == 5) {
    v->boost_target = u16(d, 100);
    v->lambda_target = u16(d + 2, 1000);
    v->ds_target = u16(d + 4, 1);
    v->out.n2o_arm = d[6] & 1;
    v->out.engine_stop = d[6] >> 1 & 1;
    v->out.shift_light = d[6] >> 2 & 1;
    v->out.warn_light = d[6] >> 3 & 1;
    v->ch[TD_CH_TBRAKE] = (float)(d[6] >> 4 & 1);
    v->ch[TD_CH_ARM] = (float)(d[6] >> 5 & 1);
  } else {
    td_event_t *e = &v->event[v->event_seq % TD_EVENTS];
    *e = (td_event_t){++v->event_seq, (uint16_t)(d[2] << 8 | d[3]), d[0] >> 4, d[0] & 15, s16(d + 4, 100), s16(d + 6, 100)};
  }
  return true;
}

/* Set frame: [0] 0xFF or curve, [1] parameter or point, [2-3] zero, [4-7] float.
 * Reply: the same frame, with [2] = 1 accepted / 0 refused and the value now in use. */
static void put_float(uint8_t *d, float v) {
  union { float f; uint32_t u; } x = {v};
  for (int i = 0; i < 4; i++) d[i] = (uint8_t)(x.u >> (24 - 8 * i));
}
static float get_float(const uint8_t *d) {
  union { uint32_t u; float f; } x = {(uint32_t)d[0] << 24 | (uint32_t)d[1] << 16 | (uint32_t)d[2] << 8 | d[3]};
  return x.f;
}
td_frame_t td_can_make_set(int c, int id, float value) {
  td_frame_t f = {TD_CAN_SET, 8, {(uint8_t)(c < 0 ? 0xFF : c), (uint8_t)id}};
  put_float(f.data + 4, value);
  return f;
}
bool td_can_handle_set(td_t *t, const td_frame_t *f, td_frame_t *ack) {
  if (f->id != TD_CAN_SET || f->len != 8) return false;
  int c = f->data[0], id = f->data[1];
  float v = get_float(f->data + 4), now = 0;
  bool ok = c == 0xFF ? td_set_param(t, id, v) : td_set_curve(t, c, id, v);
  if (c == 0xFF && id < TD_P_COUNT) now = t->tune.param[id];
  else if (c < TD_C_COUNT && id < TD_PTS) now = t->tune.curve[c][id];
  *ack = *f;
  ack->id = TD_CAN_ACK;
  ack->data[2] = ok;
  put_float(ack->data + 4, now);
  return true;
}
