/* Text in and out of the core: JSON for the dashboard, tune files, CAN maps.
 * Shared by the browser build and the PC program, so both speak exactly the
 * same format. Not needed in the control box. No libc. */
#ifndef TD_BRIDGE_H
#define TD_BRIDGE_H
#include "td.h"
#include "td_can.h"
#include "td_sim.h"

/* Writers return the length written, or 0 if the buffer was too small. */
int tb_meta(char *buf, int size);                                   /* names, units, limits */
int tb_frame(const td_t *t, uint32_t since_seq, char *buf, int size); /* live values, new events */
int tb_tune_json(const td_t *t, char *buf, int size);
int tb_slip(const sim_t *s, char *buf, int size);
int tb_tune_save(const td_tune_t *tune, char *buf, int size);

/* Readers return 0 if good, or the line number of the first problem.
 * On a problem the output is left as it was. */
int tb_tune_load(const char *text, td_tune_t *tune);
int tb_map_load(const char *text, td_canmap_t *map, int max, int *rows);
#endif
