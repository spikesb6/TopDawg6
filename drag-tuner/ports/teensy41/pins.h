/* Teensy 4.1 pin for each signal. docs/CONTROL-BOX.md shows the circuit
 * between each pin and the connector. Outputs with a timer each have their own. */
#ifndef PINS_H
#define PINS_H

#define PIN_AIN_MAP 14
#define PIN_AIN_FUEL 15
#define PIN_AIN_OIL 16
#define PIN_AIN_TPS 17
#define PIN_AIN_CLT 18
#define PIN_AIN_IAT 19
#define PIN_AIN_LAMBDA 20
#define PIN_AIN_BATT 21
#define PIN_LAMBDA_REF 24     /* J2 pin 10, the wideband's own ground */
#define PIN_SENSOR_5V 25      /* the box's 5 V sensor supply, measured */

#define PIN_FIN_TACH 29
#define PIN_FIN_DRIVESHAFT 30
#define PIN_FIN_WHEEL 31
#define PIN_DIN_ARM 26
#define PIN_DIN_TRANSBRAKE 27
#define PIN_DIN_IGNITION 28

#define PIN_PWM_BOOST 2
#define PIN_PWM_N2O 4
#define PIN_DAC_FUEL 5
#define PIN_DAC_TIMING 6
#define PIN_OUT_N2O_RELAY 7
#define PIN_OUT_ENGINE_STOP 8
#define PIN_OUT_SHIFT 9
#define PIN_OUT_WARN 10

#define PIN_CAN_TX 22         /* fixed by the chip (CAN1) */
#define PIN_CAN_RX 23
#define PIN_LED 13

/* Resistors in the box, in ohms. */
#define R_SENSOR_TOP 100000.0f   /* sensor pin to ADC pin */
#define R_SENSOR_BOTTOM 150000.0f  /* reads up to 5.5 V */
#define R_BATT_TOP 100000.0f
#define R_BATT_BOTTOM 18000.0f
#define R_THERM_PULLUP 2490.0f   /* temperature inputs to the 5 V sensor supply */

/* Trim outputs: volts at the connector with the pin held fully on
 * (3.3 V x op-amp gain of 1 + 5.1k/10k). Measure yours with the bench test. */
#define DAC_FUEL_FULL 4.983f
#define DAC_TIMING_FULL 4.983f

#define BOOST_HZ 25.0f   /* match the solenoid's data sheet; 18 is the lowest possible */
#define N2O_HZ 20.0f

#endif
