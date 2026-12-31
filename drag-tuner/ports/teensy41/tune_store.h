/* Two saved copies of the tune, written in turn. Losing power during a save
 * damages only the copy being written. Plain C so it is tested on a PC. */
#ifndef TUNE_STORE_H
#define TUNE_STORE_H
#include <stddef.h>
#include "td.h"
#define STORE_MAGIC 0x54445431u  /* change when td_tune_t changes meaning */
#define STORE_SLOTS 2

typedef struct { uint32_t magic, size, count; td_tune_t tune; uint32_t sum; } store_slot_t;

static inline uint32_t store_sum(const store_slot_t *s) {  /* CRC-32 of everything before 'sum' */
  const uint8_t *p = (const uint8_t *)s;
  uint32_t c = 0xFFFFFFFFu;
  for (size_t i = 0; i < offsetof(store_slot_t, sum); i++) {
    c ^= p[i];
    for (int k = 0; k < 8; k++) c = c >> 1 ^ (0xEDB88320u & (0u - (c & 1)));
  }
  return ~c;
}
static inline bool store_good(const store_slot_t *s) {
  return s->magic == STORE_MAGIC && s->size == sizeof(td_tune_t) && s->sum == store_sum(s);
}
/* Which copy to use, or -1 if neither is good. */
static inline int store_newest(const store_slot_t s[STORE_SLOTS]) {
  bool a = store_good(&s[0]), b = store_good(&s[1]);
  return a && b ? ((int32_t)(s[1].count - s[0].count) > 0) : a ? 0 : b ? 1 : -1;
}
/* Fill 'out' with the next save. Returns the slot to write it to. */
static inline int store_next(const store_slot_t s[STORE_SLOTS], const td_tune_t *tune, store_slot_t *out) {
  int now = store_newest(s);
  out->magic = STORE_MAGIC;
  out->size = sizeof(td_tune_t);
  out->count = now < 0 ? 1 : s[now].count + 1;
  out->tune = *tune;
  out->sum = store_sum(out);
  return now == 0 ? 1 : 0;
}
#endif
