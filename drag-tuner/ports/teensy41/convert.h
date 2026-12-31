/* ADC counts to volts at the connector. Plain C so it is tested on a PC. */
#ifndef CONVERT_H
#define CONVERT_H
#include "pins.h"
#define ADC_FULL 4095.0f
#define ADC_REF 3.3f
#define SENSOR_SCALE ((R_SENSOR_TOP + R_SENSOR_BOTTOM) / R_SENSOR_BOTTOM)
#define BATT_SCALE ((R_BATT_TOP + R_BATT_BOTTOM) / R_BATT_BOTTOM)

static inline float counts_to_volts(int counts, float scale) {
  if (counts < 0 || counts >= (int)ADC_FULL) return -1.0f;  /* at the end stop the true voltage is unknown */
  return (float)counts * (ADC_REF / ADC_FULL) * scale;
}
/* Our own senders put out a share of their 5 V supply, so measure against that
 * supply. Any error in the supply or in the ADC reference then cancels. */
static inline float sender_volts(int counts, int supply_counts) {
  float supply = counts_to_volts(supply_counts, SENSOR_SCALE);
  if (supply < 4.5f || supply > 5.4f) return -1.0f;  /* supply shorted or overloaded */
  return 5.0f * (float)counts / (float)supply_counts;
}
/* A 0-5 V signal measured against its sender's own ground wire. */
static inline float lambda_volts(int counts, int ground_counts) {
  float v = counts_to_volts(counts, SENSOR_SCALE), g = counts_to_volts(ground_counts, SENSOR_SCALE);
  return v < 0 || g < 0 || g > 1.0f ? -1.0f : v - g;  /* a volt of offset is a wiring fault */
}
/* The input divider loads a thermistor. Give back the voltage the pull-up and
 * the thermistor alone would make. */
static inline float unload_thermistor(float v) {
  if (v <= 0.0f || v >= 5.0f) return v;
  float leak = v / (R_SENSOR_TOP + R_SENSOR_BOTTOM);
  float amps = (5.0f - v) / R_THERM_PULLUP - leak;
  if (amps <= 0.0f) return 5.0f;  /* only the divider is there: open circuit */
  float ohms = v / amps;
  return 5.0f * ohms / (ohms + R_THERM_PULLUP);
}
#endif
