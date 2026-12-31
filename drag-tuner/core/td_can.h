/* CAN: read any ECU's broadcast from a table, and talk to the display.
 * TopDawg frames are 11-bit, big-endian, IDs 0x6E0 to 0x6E8. */
#ifndef TD_CAN_H
#define TD_CAN_H
#include "td.h"

typedef struct { uint32_t id; uint8_t len; uint8_t data[8]; } td_frame_t;

/* One row = one signal in someone else's CAN message.
 * value = raw * scale + offset. This is what adapts the tuner to a new ECU. */
typedef struct {
  uint32_t id;
  uint8_t ch, start, bytes; /* bytes: 1 or 2 */
  bool little_endian, is_signed;
  float scale, offset;
} td_canmap_t;

/* Feed one received frame through the map. Returns the number of signals used. */
int td_can_input(td_t *t, const td_canmap_t *map, int rows, const td_frame_t *f, uint32_t now_ms);

#define TD_CAN_BASE 0x6E0u
#define TD_CAN_LIVE_FRAMES 6        /* 0x6E0-0x6E5, every 50 ms */
#define TD_CAN_EVENT (TD_CAN_BASE + 6)
#define TD_CAN_SET (TD_CAN_BASE + 7)  /* display > box */
#define TD_CAN_ACK (TD_CAN_BASE + 8)  /* box > display */

void td_can_live(const td_t *t, td_frame_t out[TD_CAN_LIVE_FRAMES]);
td_frame_t td_can_event(const td_event_t *e);
/* Display side: rebuild the box's state from its frames. True if used. */
bool td_can_mirror(td_t *view, const td_frame_t *f, uint32_t now_ms);

/* Change one setting. curve < 0 sets parameter 'id'; otherwise curve/point. */
td_frame_t td_can_make_set(int curve, int id, float value);
/* Box side: apply a set frame and fill in the reply. False if not a set frame. */
bool td_can_handle_set(td_t *t, const td_frame_t *f, td_frame_t *ack);
#endif
