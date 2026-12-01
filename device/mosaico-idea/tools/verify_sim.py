"""Exercise the actual native C controller through simulator pointer input."""

import importlib.util
import json
import os
from pathlib import Path
import subprocess
import struct
import time

root = Path(__file__).resolve().parents[1]
workspace = root.parents[1]
output = root / "build-sim" / "evidence"
output.mkdir(parents=True, exist_ok=True)
bridge = root / "managed_components/espressif__esp-gsp/tools/sim_bridge"
spec = importlib.util.spec_from_file_location("sim_rpc", bridge / "rpc_client.py")
rpc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rpc)
incoming = output / "input.jsonl"
events = output / "events.jsonl"
incoming.write_text("", encoding="utf-8")
events.write_text("", encoding="utf-8")
ready = output / "ready.json"
ready.unlink(missing_ok=True)
preview = output / "synthetic.qoi"
pixels = bytearray(b"qoif" + struct.pack(">II", 320, 180) + bytes([3, 0]))
for y in range(180):
    for x in range(320):
        value = 220 if ((x // 20 + y // 20) % 2) else 60
        pixels.extend([0xFE, value, value, value])
pixels.extend(bytes(7) + bytes([1]))
preview.write_bytes(pixels)
env = dict(
    os.environ,
    DEMENCARE_INPUT_FILE=str(incoming),
    DEMENCARE_EVENTS_FILE=str(events),
    DEMENCARE_PREVIEW_FILE=str(preview),
)
log = (output / "native.log").open("w", encoding="utf-8")
sim = backend = None


def feed(value):
    with incoming.open("a", encoding="utf-8") as stream:
        stream.write(json.dumps(value) + "\n")
    time.sleep(0.35)


screens = [
    dict(kind="home", title="Saturday, 28 November", body="Next: Aisyah visits at 4:00 PM", hint="Touch me to talk"),
    dict(
        kind="reminder",
        event_id="ev_3",
        title="Morning medicine",
        body="Mak, it is time for your morning medicine.",
        buttons=["done", "later", "help"],
    ),
    dict(
        kind="answer", title="Aisyah visits today at 4:00 PM", body="Updated by Aisyah at 9:12 AM", status="confirmed"
    ),
    dict(kind="card", card_id="DC-AISYAH", title="Aisyah", body="Your daughter. Visiting today at 4:00 PM."),
    dict(kind="call", title="Calling Aisyah…", status="ringing"),
]
try:
    sim = subprocess.Popen(
        [
            str(workspace / ".tools/gsp-sim/sim.exe"),
            "--bundle",
            str(root / "build-sim/hello_backend_assets/app.gspb"),
            "--headless",
            "--backend-enable",
            "--backend-required",
            "--api-listen",
            "tcp://127.0.0.1:8274",
            "--frames",
            "0",
            "--ready-file",
            str(ready),
        ],
        env=env,
        stdout=log,
        stderr=log,
    )
    deadline = time.monotonic() + 15
    while not ready.exists() and time.monotonic() < deadline:
        time.sleep(0.05)
    info = json.loads(ready.read_text(encoding="utf-8"))
    backend = subprocess.Popen(
        [str(root / "build-sim/hello_backend.exe"), "--endpoint", info["backend"]], env=env, stdout=log, stderr=log
    )
    with rpc.connect(port=8274) as api:
        time.sleep(0.5)
        for version, screen in enumerate(screens, 7):
            feed(dict(t="screen", v=version, screen=screen))
            deadline = time.monotonic() + 6
            marker = f"DemenCare screen v={version} kind={screen['kind']}"
            while marker not in (output / "native.log").read_text(encoding="utf-8"):
                assert time.monotonic() < deadline, f"UI update did not finish: {marker}"
                time.sleep(0.05)
            api.call("wait", dict(frames=3))
            shot = output / f"{screen['kind']}.png"
            reply = api.call("screenshot", dict(path=str(shot), format="png"))
            assert "error" not in reply, reply
            assert shot.stat().st_size > 1000
            if screen["kind"] == "home":
                assert "error" not in api.call("tap", dict(x=240, y=270))
                assert "error" not in api.call("tap", dict(x=240, y=380))
                time.sleep(1)
                api.call("wait", dict(frames=3))
                api.call("screenshot", dict(path=str(output / "preview.png"), format="png"))
                assert "Synthetic preview accepted" in (output / "native.log").read_text(encoding="utf-8")
                assert "error" not in api.call("tap", dict(x=240, y=424))
                time.sleep(0.3)
            if screen["kind"] == "reminder":
                for x in (96, 240, 384):
                    assert "error" not in api.call("tap", dict(x=x, y=390))
                    time.sleep(0.15)
        feed(dict(t="ping"))
        with incoming.open("a", encoding="utf-8") as stream:
            stream.write("invalid console output\n")
        feed(dict(t="screen", v=8, screen=screens[0]))
        stale = output / "stale-ignored.png"
        api.call("screenshot", dict(path=str(stale), format="png"))
        assert stale.read_bytes() == (output / "call.png").read_bytes(), "Stale version changed the screen"
        feed(dict(t="listening", on=True))
        time.sleep(0.2)
        api.call("screenshot", dict(path=str(output / "listening.png"), format="png"))
        feed(dict(t="listening", on=False))
        received = [json.loads(line) for line in events.read_text(encoding="utf-8").splitlines()]
        for action in ("done", "later", "help"):
            assert dict(t="touch", action=action, event_id="ev_3") in received, (action, received)
        assert dict(t="touch", action="talk") in received, received
        assert dict(t="pong") in received, received
        print(
            json.dumps(
                dict(result="PASS", layouts=5, touches=4, stale_ignored=True, events=received, evidence=str(output)),
                indent=2,
            )
        )
finally:
    for process in (backend, sim):
        if process and process.poll() is None:
            process.terminate()
            process.wait(timeout=5)
    log.close()
