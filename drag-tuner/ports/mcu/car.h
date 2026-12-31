/* Everything about your car that the control box must know. Edit this file,
 * then build. The numbers here are placeholders: take each one from the
 * sensor's data sheet, then prove it on the bench. */
#ifndef CAR_H
#define CAR_H

/* Speed sensors: pulses per turn */
#define TACH_PULSES 4.0f        /* per engine turn: V8 tach output = 4 */
#define DS_TEETH 1.0f           /* magnets on the driveshaft collar; 4 or more reacts much faster */
#define WHEEL_TEETH 4.0f
#define WHEEL_FT 6.80f          /* how far the car rolls in one front tire turn */

/* 0.5-4.5 V pressure senders: the reading at 0.5 V and at 4.5 V */
#define MAP_KPA_AT_05V 20.0f    /* absolute pressure */
#define MAP_KPA_AT_45V 400.0f
#define FUEL_PSI_AT_05V 0.0f
#define FUEL_PSI_AT_45V 150.0f  /* must cover base pressure plus boost */
#define OIL_PSI_AT_05V 0.0f
#define OIL_PSI_AT_45V 150.0f

/* Wideband controller's 0-5 V output */
#define LAMBDA_AT_0V 0.50f
#define LAMBDA_AT_5V 1.523f

/* Throttle sensor voltage, measured on the car */
#define TPS_CLOSED_V 0.60f
#define TPS_OPEN_V 4.40f

/* Readings to take from the ECU over CAN instead of from a wire. Turn a map
 * file into these rows with (from the full project):  python3 tools/map_to_c.py maps/yours.map
 * A channel listed here is no longer read from its wire. Keep the backslash
 * at the end of every row but the last. Empty = every sensor is wired. */
#ifndef CAR_ECU_MAP
#define CAR_ECU_MAP
#endif

#endif
