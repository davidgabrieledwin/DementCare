# Device acceptance — 28 November 2026

Transport B uses `https://renewal-hope-draws-traveller.trycloudflare.com`.
Saved Vibe Mode Wi-Fi settings and verified HTTPS are active on the device.

## Passed

- Environment doctor: pinned ESP-IDF 6.2.0, ESP32-S31, Python 3.12.
- Native simulator: all five layouts, actual coordinate taps for Talk, Done,
  Later and Help, exact reminder event IDs, ping/pong, malformed input and
  stale-version rejection. Rendered images inspected.
- Source checks: formatting, component boundaries, secrets and generated-artifact
  guards pass.
- Physical home screen captured from the installed application over Iris.
- Public backend reminder `ev_5` (`med_morning`) fired at `06:26:10.970Z`.
- Physical Done tap recorded at `06:26:24.895Z`: `response: done`,
  `responseChannel: touch`; backend and device returned to home.
- Code-only app-update succeeded with matching partition table and application
  identity: operation `93f0e54c-4d5c-4112-bd25-23026fc8a789`.

Device ID: `4553502d4952495301001c2904d12080`.
The retained Vibe Mode remains version 0.4.1. No base-firmware recovery,
native flashing or whole-flash erase was used.

## Camera acceptance

The left-slot CameraBoard and SC101IOT sensor are detected. After software
restarts, first-frame capture timed out while the UI, touch and HTTPS worker
remained active during retries.

The BSP camera guide documents capture failures after software restarts when
DMA remains active. A full physical power cycle restored capture: the device
logged `Left-slot QR scanner ready; images stay on device` at 4.701 seconds
after boot. Its verified Boot ID is `14685022209844370870`.

The physical `DC-AISYAH` scan passed. At `06:54:12.997Z` the backend recorded
`Memory card DC-AISYAH shown: Aisyah.` The local camera diagnostic reported
2,169 frames processed, five QR candidates and one emitted card. The device
displayed Aisyah's card and returned home, confirmed by the operator.

The decoder took about 51 ms per frame. The final check of presentation latency
and five-second repeat spacing is pending. A smaller 280-pixel QR image made
framing easier at 25–30 cm. No camera image has been saved, logged or sent.

## Local evidence

- `build-sim/evidence/`: five native screenshots, touch events and simulator log.
- `build/device-evidence/home.png`: physical home screen.
- `build/device-evidence/reminder.png`: physical reminder and controls.
- `build/device-evidence/done-confirmed.json`: backend Done record.
- `build/device-evidence/after-done.png`: physical return to home.
- Workspace update log: `.codex-runs/mosaico/20261128T063011Z-install/raw.log`.

An initial System Update transferred all resources but failed its final app
selection against the old cached application size. After a device power cycle,
the supported `iris run-app` command started the installed application with the
expected identity. The subsequent code-only update above completed normally.
