/* What a board must provide. ports/teensy41 is the one that exists. Pin names
 * match harness/harness.json. */
#ifndef HAL_H
#define HAL_H
#include "td_can.h"
#ifdef __cplusplus
extern "C" {
#endif

/* The firmware (box.c). Call setup once, then loop forever. */
void box_setup(void);
void box_loop(void);

void hal_init(void);                 /* clocks, pins, CAN at 500 kbit/s; all outputs off */
uint32_t hal_ms(void);
void hal_watchdog_start(uint32_t ms);/* hardware watchdog: a reset must leave every output off */
void hal_watchdog_kick(void);

/* Volts at the connector pin. Return a negative number if the reading failed. */
typedef enum { AIN_MAP, AIN_FUEL, AIN_OIL, AIN_TPS, AIN_CLT, AIN_IAT, AIN_LAMBDA, AIN_BATT, AIN_COUNT } hal_ain_t;
float hal_analog(hal_ain_t pin);
/* Pulses per second; 0 when no pulse has arrived for 250 ms. */
typedef enum { FIN_TACH, FIN_DRIVESHAFT, FIN_WHEEL, FIN_COUNT } hal_fin_t;
float hal_frequency(hal_fin_t pin);
typedef enum { DIN_ARM, DIN_TRANSBRAKE, DIN_IGNITION, DIN_COUNT } hal_din_t;
bool hal_digital(hal_din_t pin);

typedef enum { PWM_BOOST, PWM_N2O, PWM_COUNT } hal_pwm_t;
void hal_pwm(hal_pwm_t pin, float percent);
typedef enum { OUT_N2O_RELAY, OUT_ENGINE_STOP, OUT_SHIFT, OUT_WARN, OUT_COUNT } hal_out_t;
void hal_output(hal_out_t pin, bool on);
typedef enum { DAC_FUEL, DAC_TIMING, DAC_COUNT } hal_dac_t;
void hal_dac_volts(hal_dac_t pin, float volts);

bool hal_can_read(td_frame_t *f);    /* false when nothing is waiting */
void hal_can_send(const td_frame_t *f); /* must never wait */
bool hal_tune_load(td_tune_t *tune); /* false if missing or damaged */
void hal_tune_save(const td_tune_t *tune); /* may take a second; called only while disarmed */

#ifdef __cplusplus
}
#endif
#endif
