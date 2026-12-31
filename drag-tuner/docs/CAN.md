# CAN messages

500 kbit/s, 11-bit IDs, 8 bytes, big-endian. The box sends 0x6E0–0x6E5 every 50 ms.

| ID | Bytes 0–1 | 2–3 | 4–5 | 6–7 |
|---|---|---|---|---|
| 0x6E0 | state, mode | fault bits | run time, ms | distance, ft |
| 0x6E1 | engine rpm | MAP, kPa ×10 | throttle, % ×10 (signed) | lambda ×1000 |
| 0x6E2 | driveshaft rpm | mph ×10 | oil psi ×10 | fuel psi ×10 |
| 0x6E3 | coolant °F ×10 (signed) | intake °F ×10 (signed) | volts ×100 | valid bits, in channel order |
| 0x6E4 | fuel trim, % ×100 (signed) | timing trim, ° ×100 (signed) | boost duty, % ×100 | nitrous, % ×100 |
| 0x6E5 | target boost, psi ×100 | target lambda ×1000 | driveshaft limit, rpm | flags, unused |

States: 0 idle, 1 armed, 2 staged, 3 run, 4 coast. Fault bits and channel order are in `core/td.h`.
Flags: bit 0 nitrous relay, 1 engine stop, 2 shift light, 3 warning, 4 trans brake, 5 armed.

An ECU that reads its trims from 0x6E4 must go to **no trim** if the message stops for 200 ms.

| ID | Use | Bytes |
|---|---|---|
| 0x6E6 | One adjustment | action (high 4 bits) and reason (low 4), count, run time ms (2), before ×100 (2, signed), after ×100 (2, signed) |
| 0x6E7 | Display asks for a change | 0xFF or curve number, setting or point number, 0, 0, value as a 32-bit float |
| 0x6E8 | Box answers | same, with byte 2 = 1 if accepted, and the value now in use |

Sending not-a-number in 0x6E7 changes nothing and returns the current value.
