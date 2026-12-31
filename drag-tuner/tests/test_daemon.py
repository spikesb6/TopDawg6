"""The PC program end to end, and proof that the harness checker catches mistakes."""
import copy, json, socket, subprocess, sys, tempfile, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import harness

BIN = str(ROOT / "build/topdawg")


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def call(port, path, body=None, head=None):
    r = urllib.request.Request(f"http://127.0.0.1:{port}{path}", None if body is None else body.encode(), head or {})
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(r, timeout=5) as f: return f.status, f.read().decode()
    except urllib.error.HTTPError as e: return e.code, e.read().decode()


def start(*args):
    port = free_port()
    p = subprocess.Popen([BIN, *args, "--port", str(port)], cwd=ROOT, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try: call(port, "/meta"); return p, port
        except OSError: time.sleep(.05)
    raise SystemExit("topdawg did not start")


def test_web():
    p, port = start("--sim", "slick")
    ok = {"X-TopDawg": "1"}
    try:
        meta = json.loads(call(port, "/meta")[1])
        ids = [x["id"] for x in meta["params"]]
        assert call(port, "/set", "-1 0 1")[0] == 403, "no header"
        assert call(port, "/set", "-1 0 1", {**ok, "Host": "evil.example"})[0] == 403, "foreign name"
        assert call(port, "/set", "junk", ok)[0] == 400
        assert call(port, "/restart", "1", ok)[0] == 200
        assert call(port, "/set", f"-1 {ids.index('OIL_MIN')} 33", ok)[0] == 200
        assert json.loads(call(port, "/tune")[1])["param"][ids.index("OIL_MIN")] == 33
        assert call(port, "/load", "topdawg-tune 1\nWRONG 1\n", ok) == (400, "Problem on line 2.")
        time.sleep(1)  # the demo car arms itself after half a second
        assert call(port, "/set", "-1 0 1", ok)[0] == 409, "armed means locked"
        with socket.create_connection(("127.0.0.1", port)) as s:
            s.sendall(b"GET /live HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")
            s.settimeout(5)
            data = b""
            while data.count(b"\n\n") < 5: data += s.recv(65536)
        frame = json.loads(data.split(b"\n\n")[2].split(b"data: ")[1])
        assert len(frame["ch"]) == len(meta["channels"]) and frame["state"] > 0
    finally:
        p.terminate(); p.wait()
    p, port = start("--sim", "good", "--bind", "0.0.0.0")
    try: assert call(port, "/set", "-1 0 1", ok)[0] == 403, "open to the network with no PIN"
    finally: p.terminate(); p.wait()
    p, port = start("--sim", "good", "--pin", "4711")
    try:
        assert call(port, "/restart", "0", ok)[0] == 401 and call(port, "/restart", "0", {"X-TopDawg": "4711"})[0] == 200
    finally: p.terminate(); p.wait()


def test_monitor():
    """What the display rebuilds from CAN alone must match what the box did."""
    with tempfile.TemporaryDirectory() as d:
        log = f"{d}/run.log"
        run = lambda *a: subprocess.run([BIN, *a, "--once"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.splitlines()
        sent = json.loads(run("--sim", "slick", "--record", log)[0])
        seen = json.loads(run("--replay", log, "--monitor")[0])
    for k in ("state", "faults", "seq"): assert sent[k] == seen[k], k
    for a, b in zip(sent["events"], seen["events"], strict=True):
        assert a[1:4] == b[1:4] and abs(a[4] - b[4]) < .02 and abs(a[5] - b[5]) < .02, (a, b)


def test_harness():
    good = json.loads((ROOT / "harness/harness.json").read_text())
    assert harness.check(good) == []
    wire = lambda h, i: next(w for w in h["wires"] if w["id"] == i)
    breaks = {
        "thin wire on a big fuse": lambda h: wire(h, "W24").update(awg=16),
        "wire too thick for the contact": lambda h: wire(h, "W04").update(awg=12),
        "missing wire": lambda h: h["wires"].remove(wire(h, "W50")),
        "two wires in one pin": lambda h: wire(h, "W46").update(to="J2.4"),
        "long CAN stub": lambda h: [wire(h, i).update(ft=4) for i in ("W57", "W58")],
        "unfused power": lambda h: wire(h, "W04").pop("fuse"),
        "voltage loss": lambda h: wire(h, "W25").update(ft=40),
        "sensor ground on the power stud": lambda h: wire(h, "W44").update({"from": "GS.1"}),
        "firmware pin not wired": lambda h: h["connectors"]["J1"]["pins"]["12"].pop("hal"),
        "swappable plugs": lambda h: h["connectors"]["J3"].update(plug="DTM06-12SA"),
    }
    pins = (ROOT / "ports/teensy41/pins.h").read_text()
    assert harness.check_board({"AIN_MAP"}, pins) == []
    assert harness.check_board({"AIN_MAP"}, pins.replace("PIN_AIN_MAP 14", "PIN_AIN_MAP 15")), "shared Teensy pin"
    assert harness.check_board({"AIN_NEW"}, pins), "signal with no Teensy pin"
    for name, f in breaks.items():
        h = copy.deepcopy(good)
        f(h)
        assert harness.check(h), f"not caught: {name}"


for t in (test_web, test_monitor, test_harness): t()
print("PC program and harness checker: passed")
