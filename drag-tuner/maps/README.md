# CAN maps

One line per signal. This is all you write to read a new ECU:

    # can-id  channel  start-byte  bytes  be|le  u|s  scale  offset
    0x5E8     RPM      2           2      be     u    1      0

`value = raw × scale + offset`. Channels are `RPM MAP TPS LAMBDA DS MPH OIL FUEL CLT IAT BATT TBRAKE ARM`,
in rpm, kPa, %, λ, rpm, mph, psi, psi, °F, °F, V, 0/1, 0/1.

- `generic-node.map` – this project's own layout, for a home-made sensor node or an ECU with a programmable CAN output.
- `megasquirt-dash.map` – MegaSquirt "simplified dash broadcast". **Not checked**: the byte layout was written from
  memory because the maker's document could not be opened, and it has not been tried on an ECU. Compare it with the
  *Megasquirt CAN Broadcast* document, then watch the live values against TunerStudio before you rely on it.

The PC program reads these files directly. For the control box, run `python3 tools/map_to_c.py maps/yours.map` and paste
the result into `ports/mcu/car.h`.

To test a map without the car: record the bus with `candump -L can0 > log.txt`, then
`./build/topdawg --replay log.txt --map maps/yours.map`.
