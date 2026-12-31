/* Speed from pulse timing. Plain C so it is tested on a PC. */
#ifndef PULSE_H
#define PULSE_H
#include <stdint.h>
#define PULSE_KEEP 5           /* edge times kept: up to four gaps */
#define PULSE_LOST_US 250000u  /* no pulse for this long = stopped */
#define PULSE_SPAN_US 40000u   /* average over no more than this, to stay quick */

typedef struct { uint32_t edge[PULSE_KEEP], n, min_gap; } pulse_t;

/* From the pin interrupt. Edges closer than min_gap are ignition noise. */
static inline void pulse_edge(volatile pulse_t *p, uint32_t us) {
  if (p->n) {
    uint32_t gap = us - p->edge[(p->n - 1) % PULSE_KEEP];
    if (gap < p->min_gap) return;
    if (gap > PULSE_LOST_US) p->n = 0;  /* starting again: the old edge means nothing */
  }
  p->edge[p->n % PULSE_KEEP] = us;
  /* Stay clear of the counter's limit without changing which slot is next. */
  p->n = p->n >= 1000000000u ? p->n - 500000000u + 1 : p->n + 1;
}
/* 'p' is a copy taken with interrupts off. */
static inline float pulse_hz(const pulse_t *p, uint32_t us) {
  if (p->n < 2) return 0;
  uint32_t last = p->edge[(p->n - 1) % PULSE_KEEP], age = us - last;
  if (age > PULSE_LOST_US) return 0;
  uint32_t gaps = p->n - 1 < PULSE_KEEP - 1 ? p->n - 1 : PULSE_KEEP - 1, used = 1;
  uint32_t span = last - p->edge[(p->n - 2) % PULSE_KEEP];
  for (uint32_t g = 2; g <= gaps; g++) {
    uint32_t s = last - p->edge[(p->n - 1 - g) % PULSE_KEEP];
    if (s > PULSE_SPAN_US) break;
    span = s; used = g;
  }
  /* When the next pulse is late the shaft has slowed: say so without waiting. */
  if (age > span / used) return 1e6f / (float)age;
  return 1e6f * (float)used / (float)span;
}
#endif
