/* A drag car to test the tuner against. A teaching model with made-up but
 * sensible numbers - it shows how the controls behave, not what a car will run. */
#ifndef TD_SIM_H
#define TD_SIM_H
#include "td.h"

typedef enum { SIM_GOOD, SIM_SLICK, SIM_LEAN, SIM_PUMP, SIM_O2, SIM_OIL, SIM_COUNT } sim_scene_t;
typedef enum { SIM_TURBO, SIM_NITROUS, SIM_NA, SIM_CARS } sim_car_t;

typedef struct {
  sim_scene_t scene;
  sim_car_t car;
  uint32_t ms;
  float speed, dist, wheel;     /* m/s, m, driven-wheel surface speed m/s */
  float rpm, boost, lambda, fuel_psi, throttle;
  float delay[100];             /* exhaust travel time to the O2 sensor */
  int delay_i, gear;
  uint32_t noise;
  bool launched, finished, stopped;
  float t0, slip_grip;
  float slip60, slip330, slip660, slip1000, slip1320, mph660, mph1320; /* time slip */
} sim_t;

#define SIM_LAUNCH_MS 3000
void sim_init(sim_t *s, sim_car_t car, sim_scene_t scene);
/* Advance 5 ms: read the tuner's outputs, move the car, feed the sensors. */
void sim_step(sim_t *s, td_t *t);
/* The tune each demo car starts with. */
void sim_tune(td_tune_t *tune, sim_car_t car);
#endif
