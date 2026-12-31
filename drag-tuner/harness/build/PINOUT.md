# Pinout and materials

Made by `tools/harness.py` from `harness/harness.json`. Do not edit.

## J1: power and outputs

Box side DT13-12PA, harness plug DT06-12SA, wedge W12S.

| Pin | Signal | Detail | Wire | Color | AWG | Goes to |
|---|---|---|---|---|---|---|
| 1 | Battery + | 12 V, always on, fused | W04 | RED | 16 | Fuse block, F1 |
| 2 | Ground | Power ground | W05 | BLK | 16 | Ground stud |
| 3 | Ground | Power ground, second path | W06 | BLK | 16 | Ground stud |
| 4 | Ignition | 12 V with the key on | W08 | PNK | 20 | Ignition splice |
| 5 | Boost solenoid | Low-side PWM, 3 A | W17 | BRN | 18 | Boost solenoid, - |
| 6 | Spare | Fit a sealing plug | – | – | – | – |
| 7 | Nitrous pulse | Low-side to the solid-state relay | W21 | BRN/YEL | 20 | Nitrous solid-state relay, C- |
| 8 | Nitrous relay | Low-side relay coil | W19 | BRN/WHT | 20 | Relay 2: nitrous, 85 |
| 9 | Shift light | Low-side, 1 A | W27 | GRY | 20 | Shift light, - |
| 10 | Warning light | Low-side, 1 A | W29 | GRY/RED | 20 | Warning light, - |
| 11 | Engine stop | Grounds the ECU's cut input | W30 | GRY/BLK | 20 | Engine ECU, STOP |
| 12 | Tach in | 12 V square wave | W31 | WHT | 20 | Engine ECU, TACH |

## J2: analog sensors

Box side DTM13-12PA, harness plug DTM06-12SA, wedge WM-12S.

| Pin | Signal | Detail | Wire | Color | AWG | Goes to |
|---|---|---|---|---|---|---|
| 1 | 5 V sensor supply | Limited to 0.05 A in the box | W36 | GRY/ORG | 20 | 5 V splice |
| 2 | Sensor ground | Never tie to the chassis | W40 | BLK/WHT | 20 | Sensor ground splice |
| 3 | Manifold pressure | 0.5–4.5 V | W46 | GRN | 20 | Manifold pressure sensor, SIG |
| 4 | Fuel pressure | 0.5–4.5 V | W47 | GRN/WHT | 20 | Fuel pressure sensor, SIG |
| 5 | Oil pressure | 0.5–4.5 V | W48 | TAN | 20 | Oil pressure sensor, SIG |
| 6 | Throttle | 0–5 V tap | W49 | BLU | 20 | Engine ECU, TPS |
| 7 | Coolant temp | 2-wire thermistor | W50 | YEL | 20 | Coolant sensor, SIG |
| 8 | Intake air temp | 2-wire thermistor | W51 | TAN/WHT | 20 | Intake air sensor, SIG |
| 9 | Lambda + | 0–5 V | W52 | PPL | 20 | Wideband controller, OUT+ |
| 10 | Lambda − | Wideband's own reference | W53 | PPL/WHT | 20 | Wideband controller, OUT- |
| 11 | Spare | Fit a sealing plug | – | – | – | – |
| 12 | Shield | Drain, this end only | W54 | BARE | 20 | Cable shields, 1 |

## J3: can, speed and trims

Box side DTM13-12PB, harness plug DTM06-12SB, wedge WM-12S.

| Pin | Signal | Detail | Wire | Color | AWG | Goes to |
|---|---|---|---|---|---|---|
| 1 | CAN high | 500 kbit/s | W55 | YEL | 20 | CAN high splice |
| 2 | CAN low | 500 kbit/s | W56 | GRN | 20 | CAN low splice |
| 3 | CAN shield | Drain, this end only | W61 | BARE | 20 | Cable shields, 2 |
| 4 | Driveshaft speed | Open-collector Hall | W62 | WHT/BLU | 20 | Driveshaft speed sensor, SIG |
| 5 | Front wheel speed | Open-collector Hall | W63 | WHT/GRN | 20 | Front wheel speed sensor, SIG |
| 6 | Hall supply | 12 V, limited to 0.25 A | W64 | RED/BLK | 20 | Hall supply splice |
| 7 | Hall ground | Sensor return | W67 | BLK/YEL | 20 | Hall ground splice |
| 8 | Trans brake | 12 V = brake on | W70 | PPL/BLK | 20 | Trans brake feed |
| 9 | Arm switch | 12 V = armed | W11 | PNK/BLK | 20 | Arm splice |
| 10 | Fuel trim out | 2.5 V = no change | W71 | BLU/WHT | 20 | Engine ECU, AIN1 |
| 11 | Timing trim out | 2.5 V = no change | W72 | BLU/YEL | 20 | Engine ECU, AIN2 |
| 12 | Trim ground | To ECU sensor ground | W73 | BLK/BLU | 20 | Engine ECU, SGND |

## Fuses

| Fuse | Amps | Feeds |
|---|---|---|
| FM | 60 | Main fuse, within 7 in of the battery |
| FI | 25 | Car's own switched-supply fuse |
| F1 | 10 | Control box |
| F2 | 5 | Switches and lights |
| F3 | 10 | Boost solenoid and relay coils |
| F4 | 40 | Nitrous solenoids |
| F5 | 10 | Wideband controller |
| F6 | 5 | Display |

## Wire to buy

| AWG | Color | Feet |
|---|---|---|
| 6 | BLK | 16 |
| 6 | RED | 16 |
| 10 | BLK | 7 |
| 10 | RED | 3 |
| 10 | RED/YEL | 9 |
| 12 | PNK | 4 |
| 16 | BLK | 8 |
| 16 | RED | 4 |
| 18 | BLK | 6 |
| 18 | BRN | 10 |
| 18 | ORG | 17 |
| 18 | PNK | 3 |
| 18 | PNK/YEL | 6 |
| 20 | BLK | 9 |
| 20 | BLK/BLU | 4 |
| 20 | BLK/WHT | 23 |
| 20 | BLK/YEL | 21 |
| 20 | BLU | 4 |
| 20 | BLU/WHT | 4 |
| 20 | BLU/YEL | 4 |
| 20 | BRN/WHT | 4 |
| 20 | BRN/YEL | 4 |
| 20 | GRN | 22 |
| 20 | GRN/WHT | 12 |
| 20 | GRY | 4 |
| 20 | GRY/BLK | 4 |
| 20 | GRY/ORG | 17 |
| 20 | GRY/RED | 4 |
| 20 | PNK | 14 |
| 20 | PNK/BLK | 9 |
| 20 | PNK/GRN | 5 |
| 20 | PPL | 6 |
| 20 | PPL/BLK | 6 |
| 20 | PPL/WHT | 6 |
| 20 | RED/BLK | 21 |
| 20 | TAN | 12 |
| 20 | TAN/WHT | 12 |
| 20 | WHT | 4 |
| 20 | WHT/BLU | 7 |
| 20 | WHT/GRN | 15 |
| 20 | YEL | 22 |
