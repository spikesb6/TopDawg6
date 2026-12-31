/* The control box on a Teensy 4.1. The circuit is in docs/CONTROL-BOX.md. */
#include <Arduino.h>
#include <avr/eeprom.h>
#include <FlexCAN_T4.h>
#include "hal.h"
#include "car.h"
#include "convert.h"
#include "pins.h"
#include "pulse.h"
#include "tune_store.h"

static const uint8_t AIN[AIN_COUNT] = {PIN_AIN_MAP, PIN_AIN_FUEL, PIN_AIN_OIL, PIN_AIN_TPS, PIN_AIN_CLT, PIN_AIN_IAT, PIN_AIN_LAMBDA, PIN_AIN_BATT};
static const uint8_t FIN[FIN_COUNT] = {PIN_FIN_TACH, PIN_FIN_DRIVESHAFT, PIN_FIN_WHEEL};
static const uint8_t DIN[DIN_COUNT] = {PIN_DIN_ARM, PIN_DIN_TRANSBRAKE, PIN_DIN_IGNITION};
static const uint8_t PWM[PWM_COUNT] = {PIN_PWM_BOOST, PIN_PWM_N2O};
static const uint8_t OUT[OUT_COUNT] = {PIN_OUT_N2O_RELAY, PIN_OUT_ENGINE_STOP, PIN_OUT_SHIFT, PIN_OUT_WARN};
static const uint8_t DAC[DAC_COUNT] = {PIN_DAC_FUEL, PIN_DAC_TIMING};

static FlexCAN_T4<CAN1, RX_SIZE_256, TX_SIZE_16> can1;
static volatile pulse_t pulse[FIN_COUNT];

static void tach_edge() { pulse_edge(&pulse[FIN_TACH], micros()); }
static void ds_edge() { pulse_edge(&pulse[FIN_DRIVESHAFT], micros()); }
static void wheel_edge() { pulse_edge(&pulse[FIN_WHEEL], micros()); }

/* Shortest believable gap: 70% of the gap at the core's highest valid speed. */
static uint32_t gap_us(float top_rpm, float pulses) { return (uint32_t)(0.7f * 60e6f / (top_rpm * pulses)); }

static void drive(uint8_t pin, bool on) {
  digitalWriteFast(pin, on);
  pinMode(pin, OUTPUT);       /* also takes the pin back from its PWM timer */
  digitalWriteFast(pin, on);
}

void hal_init(void) {
  /* Outputs first. Until here each driver is held off by its own resistor. */
  for (uint8_t p : OUT) drive(p, false);
  for (uint8_t p : PWM) drive(p, false);
  for (uint8_t p : DAC) drive(p, false);  /* 0 V: the ECU reads "no trim" */

  analogWriteResolution(12);
  analogWriteFrequency(PIN_PWM_BOOST, BOOST_HZ);
  analogWriteFrequency(PIN_PWM_N2O, N2O_HZ);
  for (uint8_t p : DAC) analogWriteFrequency(p, 20000);

  analogReadResolution(12);
  analogReadAveraging(4);
  for (uint8_t p : AIN) pinMode(p, INPUT_DISABLE);
  pinMode(PIN_LAMBDA_REF, INPUT_DISABLE);
  pinMode(PIN_SENSOR_5V, INPUT_DISABLE);

  /* The input chip inverts, so "on" is low. Pulled up, a lost chip reads "off". */
  for (uint8_t p : DIN) pinMode(p, INPUT_PULLUP);
  for (uint8_t p : FIN) pinMode(p, INPUT_PULLUP);
  pulse[FIN_TACH].min_gap = gap_us(14000, TACH_PULSES);
  pulse[FIN_DRIVESHAFT].min_gap = gap_us(12000, DS_TEETH);
  pulse[FIN_WHEEL].min_gap = gap_us(330 * 88 / WHEEL_FT, WHEEL_TEETH);  /* 1 mph = 88 ft a minute */
  attachInterrupt(FIN[FIN_TACH], tach_edge, FALLING);
  attachInterrupt(FIN[FIN_DRIVESHAFT], ds_edge, FALLING);
  attachInterrupt(FIN[FIN_WHEEL], wheel_edge, FALLING);

  can1.begin();
  can1.setBaudRate(500000);
  drive(PIN_LED, true);  /* the board's own light: the program is running */
}

uint32_t hal_ms(void) { return millis(); }

/* ---- watchdog: WDOG3 (RTWDOG) on the chip's separate 32 kHz clock ---- */
void hal_watchdog_start(uint32_t ms) {
  uint32_t ticks = ms * 32768u / 1000u;
  if (ticks > 0xFFFF) ticks = 0xFFFF;  /* two seconds is the longest */
  CCM_CCGR5 |= CCM_CCGR5_WDOG3(CCM_CCGR_ON);
  __disable_irq();
  /* Unlock, then set everything within the short window the chip allows. */
  if (WDOG3_CS & (1 << 13)) WDOG3_CNT = 0xD928C520;
  else {
    *(volatile uint16_t *)(IMXRT_WDOG3_ADDRESS + 4) = 0xC520;
    *(volatile uint16_t *)(IMXRT_WDOG3_ADDRESS + 4) = 0xD928;
  }
  for (int i = 0; i < 1000 && !(WDOG3_CS & (1 << 11)); i++) {}
  WDOG3_TOVAL = ticks;
  WDOG3_WIN = 0;
  /* 32-bit commands, 32 kHz clock, on, may be changed later. Runs during sleep and stop too. */
  WDOG3_CS = (1 << 13) | (1 << 8) | (1 << 7) | (1 << 5) | (1 << 1) | (1 << 0);
  __enable_irq();
  for (int i = 0; i < 200 && !(WDOG3_CS & (1 << 10)); i++) delayMicroseconds(1);
  hal_watchdog_kick();
}
void hal_watchdog_kick(void) {
  __disable_irq();
  WDOG3_CNT = 0xB480A602;
  __enable_irq();
}

/* ---- inputs ---- */
float hal_analog(hal_ain_t pin) {
  int raw = analogRead(AIN[pin]);
  switch (pin) {
    case AIN_MAP: case AIN_FUEL: case AIN_OIL:
      return sender_volts(raw, analogRead(PIN_SENSOR_5V));
    case AIN_CLT: case AIN_IAT:
      return unload_thermistor(sender_volts(raw, analogRead(PIN_SENSOR_5V)));
    case AIN_LAMBDA:
      return lambda_volts(raw, analogRead(PIN_LAMBDA_REF));
    case AIN_BATT:
      return counts_to_volts(raw, BATT_SCALE);
    default:  /* the throttle sensor runs on the ECU's 5 V, not ours */
      return counts_to_volts(raw, SENSOR_SCALE);
  }
}
float hal_frequency(hal_fin_t pin) {
  pulse_t p;
  __disable_irq();
  for (int i = 0; i < PULSE_KEEP; i++) p.edge[i] = pulse[pin].edge[i];
  p.n = pulse[pin].n;
  uint32_t now = micros();
  __enable_irq();
  return pulse_hz(&p, now);
}
bool hal_digital(hal_din_t pin) { return !digitalReadFast(DIN[pin]); }

/* ---- outputs ---- */
static void timer(uint8_t pin, float share) {
  static bool running[CORE_NUM_DIGITAL];
  if (share >= 0.001f && share < 0.999f) {
    analogWrite(pin, (int)(share * 4096 + 0.5f));
    running[pin] = true;
    return;
  }
  /* A timer finishes its cycle (up to 50 ms) before it obeys. Off must mean off
   * now, so take the pin back; and leave the timer at zero, so that it does not
   * start again with the old value. */
  if (running[pin]) analogWrite(pin, 0);
  running[pin] = false;
  drive(pin, share >= 0.999f);
}
void hal_pwm(hal_pwm_t pin, float percent) { timer(PWM[pin], percent * 0.01f); }
void hal_output(hal_out_t pin, bool on) { digitalWriteFast(OUT[pin], on); }
void hal_dac_volts(hal_dac_t pin, float volts) { timer(DAC[pin], volts / (pin == DAC_FUEL ? DAC_FUEL_FULL : DAC_TIMING_FULL)); }

/* ---- CAN ---- */
bool hal_can_read(td_frame_t *f) {
  CAN_message_t m;
  while (can1.read(m)) {
    if (m.flags.extended || m.flags.remote || m.len > 8) continue;
    f->id = m.id;
    f->len = m.len;
    memcpy(f->data, m.buf, 8);
    return true;
  }
  return false;
}
void hal_can_send(const td_frame_t *f) {
  CAN_message_t m;
  m.id = f->id;
  m.len = f->len;
  memcpy(m.buf, f->data, 8);
  can1.write(m);  /* queues or drops when the bus is not answering; never waits */
}

/* ---- saved tune ---- */
static void read_slots(store_slot_t s[STORE_SLOTS]) { eeprom_read_block(s, (const void *)0, sizeof(store_slot_t) * STORE_SLOTS); }
static_assert(sizeof(store_slot_t) * STORE_SLOTS <= E2END + 1, "tune does not fit in the saved memory");

bool hal_tune_load(td_tune_t *tune) {
  static store_slot_t s[STORE_SLOTS];
  read_slots(s);
  int i = store_newest(s);
  if (i < 0) return false;
  *tune = s[i].tune;
  return true;
}
void hal_tune_save(const td_tune_t *tune) {
  static store_slot_t s[STORE_SLOTS], next;
  hal_watchdog_start(2000);  /* writing flash stops everything for longer than the normal limit */
  read_slots(s);
  int slot = store_next(s, tune, &next);
  /* Any byte can trigger a flash erase of up to 0.4 s, so kick after each. */
  for (size_t i = 0; i < sizeof next; i++) {
    eeprom_write_byte((uint8_t *)(slot * sizeof(store_slot_t) + i), ((const uint8_t *)&next)[i]);
    hal_watchdog_kick();
  }
  hal_watchdog_start(50);
}
