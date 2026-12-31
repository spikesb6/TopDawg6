# Control box: Teensy 4.1

> **Status:** the program compiles for this board and its logic passes tests on a PC with a simulated car. It has never run
> on a real Teensy, and this circuit has never been built. Bench-test all of it before it goes near a car.

## Why this board

A [Teensy 4.1](https://www.sparkfun.com/teensy-4-1.html) ($31.50 and in stock at SparkFun on 12 December 2026) sits on a carrier board you make.

- It has a fast processor with CAN built in, enough PWM outputs, and enough analog inputs for this harness.
- It is programmed over USB with the free Arduino program. No special tool is needed.
- A failed one unplugs and is replaced at the track. Buy two.

Its limits: it is a hobby board, not rated for automotive heat or vibration, so mount the box in the cabin on soft mounts.
[No pin may see more than 3.3 V](https://www.pjrc.com/teensy/card11b_rev4_web.pdf), so **never wire a car signal straight to it**.
For boxes you would sell, move to a custom board with automotive-rated parts. Only `ports/teensy41/` would change.

## Load the program

1. Install the Arduino IDE with Teensy support (instructions at pjrc.com). It includes the FlexCAN_T4 CAN library.
2. Unzip `dist/TopDawgBox.zip` and open `TopDawgBox.ino`.
3. Edit `car.h`: pulses per turn, wheel size and sensor ranges.
4. Choose board **Teensy 4.1** and upload. For the bench test, first set `BENCH_TEST` to 1.

With no saved tune the box is in log only. Changes made on the display are saved a second later, only while disarmed.

To read an ECU's sensors over CAN, run `python3 tools/map_to_c.py maps/yours.map` and paste the result into `car.h`. Those
channels are then no longer read from their wires. The box does not read map files itself.

## Teensy pins

| Teensy pin | Signal | Connector | Circuit |
|---|---|---|---|
| 2 | Boost solenoid | J1-5 | E |
| 4 | Nitrous pulse | J1-7 | E |
| 5 | Fuel trim out | J3-10 | F |
| 6 | Timing trim out | J3-11 | F |
| 7 | Nitrous relay | J1-8 | E |
| 8 | Engine stop | J1-11 | E |
| 9 | Shift light | J1-9 | E |
| 10 | Warning light | J1-10 | E |
| 14 | Manifold pressure | J2-3 | A |
| 15 | Fuel pressure | J2-4 | A |
| 16 | Oil pressure | J2-5 | A |
| 17 | Throttle | J2-6 | A |
| 18 | Coolant temp | J2-7 | A + 2,490 Ω pull-up |
| 19 | Intake air temp | J2-8 | A + 2,490 Ω pull-up |
| 20 | Lambda + | J2-9 | A |
| 21 | Battery + | J1-1 | B |
| 22, 23 | CAN transmit, receive | J3-1, J3-2 | G |
| 24 | Lambda − | J2-10 | A |
| 25 | Sensor 5 V, measured | J2-1 | A |
| 26 | Arm switch | J3-9 | C |
| 27 | Trans brake | J3-8 | C |
| 28 | Ignition | J1-4 | C |
| 29 | Tach in | J1-12 | C |
| 30 | Driveshaft speed | J3-4 | D |
| 31 | Front wheel speed | J3-5 | D |

## Circuits

**A. Analog input.** Connector, 100 kΩ, Teensy pin. From the Teensy pin to ground: 150 kΩ and 100 nF. Clamp the pin to
3.3 V and ground with a BAT54S. 5 V reads as 3.0 V, and it reads up to 5.5 V. The two temperature inputs also get 2,490 Ω
(1%) from the connector side to the sensor 5 V. Use 1% resistors.

**B. Battery voltage.** As A, with 100 kΩ and 18 kΩ, taken after the reverse-battery protection.

**C. 12 V switch and tach.** Connector, 47 kΩ, one input of an SN74LVC14A running on 3.3 V, its output to the Teensy pin.
From the chip input to ground: 15 kΩ and 1 nF, plus a BAT54S clamp. The chip inverts, and the program expects that.

**D. Hall speed input.** 4.7 kΩ pull-up from the connector pin to 3.3 V through a small diode (cathode to the connector), then
10 kΩ to another SN74LVC14A input with 1 nF to ground and a BAT54S clamp. C and D together use all six inputs of one chip.

**E. Low-side output.** Teensy pin, a 74HCT244 buffer running on 5 V (both enable pins to ground), one channel of an ST VNLD5090-E protected driver, connector.
Fit 10 kΩ to ground at **both** the buffer input and the driver input: they hold every output off while the Teensy starts or
restarts. Three VNLD5090-E make six outputs. Relays and solenoids need their own diodes as well (see the harness).

**F. Trim output.** Teensy pin, 10 kΩ, then 1 µF and 100 kΩ to ground, then an MCP6002 op-amp on 5 V with a gain of 1.51 (10 kΩ to
ground, 5.1 kΩ feedback), then 1 kΩ to the connector. Clamp the connector side. While the Teensy restarts this gives 0 V, which the
ECU must be set to read as "no change".

**G. CAN.** NXP TJA1051T/3: VCC to 5 V, VIO to 3.3 V, S to ground. 120 Ω across CAN high and low, and a CAN surge protector at the connector.

**H. Power.** J1-1, a 2 A fuse, reverse-battery protection, an automotive surge diode (SMCJ18A size), then a 5 V 1 A regulator rated for
at least 36 V in. Its 5 V feeds the Teensy's VIN and the chips. **Cut the link between VUSB and VIN under the Teensy**, or the car and
your laptop will feed each other. The outside sensors get their own 5 V from a TLE4250-2G, which follows the main 5 V and limits a
shorted wire to about 50 mA. The Hall sensors' 12 V goes through a 100 mA resettable fuse. J1-1 is always on, so open the main disconnect
when the car is parked.

**Grounds.** One solid ground layer. J1-2 and J1-3, the output drivers and the regulator meet at one end, and J2-2, J3-7 and
J3-12 at the other.

### Check these before ordering

I could not open the makers' data sheets, so confirm:

- VNLD5090-E: input levels, supply pin, fault pins and how much solenoid energy it can absorb. ST lists it as active; Octopart lists it as obsolete.
- TLE4250-2G: output capacitor, and its rating with the output shorted to battery.
- TJA1051T/3 and SN74LVC14A: absolute maximum input voltages.
- That the Teensy's 3.3 V pin can supply the chips on it. They need only a few milliamps.

Circuit values here are design figures, not measured ones. Have someone who designs car electronics review the board before you pay for it.

## Bench test

Use a current-limited supply at 13 V and 0.5 A, with 12 V lamps in place of solenoids. Set `BENCH_TEST` to 1 and open the serial monitor.

1. **Before fitting the Teensy:** 5 V and 3.3 V rails are right, every output is off, and no Teensy socket pin is above 3.3 V with 14.5 V on
   the 12 V inputs and 5 V on the analog inputs.
2. Put a known voltage on each analog input. The throttle, lambda and battery readings must match a meter within 0.05 V. The rest are scaled as if
   the sensor supply were exactly 5 V, so expect (volts ÷ measured supply) × 5. Lift the wire and it must read near zero, or 5 V on the temperature inputs.
3. Work each switch. Feed the speed inputs a known frequency.
4. Press `b n r e s l` in turn. Only that lamp may light, for half a second. `b` and `n` flash fast.
5. Press `0` to `9` for the trim outputs and use a meter. The key times 0.5 is the voltage. `9` is fully on: put that voltage in `pins.h` as `DAC_FUEL_FULL` and
   `DAC_TIMING_FULL`. They hold for half a second, so use the meter's max-hold.
6. Press `w`. The program hangs on purpose with the shift light on. The light must go out at once, and the next message must
   say `RESTARTED BY WATCHDOG`. **If it does not, do not use the box.**
7. Pull power and plug it back in twenty times with every lamp connected. No lamp may flicker.
8. Short each sensor wire to ground and to 5 V, one at a time. The other readings must stay right.

Then set `BENCH_TEST` back to 0, upload, connect the display, and follow the first-time steps on the dashboard's Install page.

## Build it without Arduino

Put copies of [cores](https://github.com/PaulStoffregen/cores) (as `cores`) and [FlexCAN_T4](https://github.com/tonton81/FlexCAN_T4)
(as `flexcan`) in one folder, install the Arm compiler (`arm-none-eabi-g++`), and run `make teensy TEENSY=that-folder`.
