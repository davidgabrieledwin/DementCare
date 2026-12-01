# DemenCare device IDEA — build brief

The ESP-Mosaico keeps its official firmware. DemenCare runs as an **IDEA** built with
[esp-mosaico-vibe](https://github.com/esp-mosaico/esp-mosaico-vibe). Voice runs through the
Agora agent in the laptop browser that sits next to the device; the device is the person's
**screen, touch and camera**. The browser bridges the device to the DemenCare backend.

```
Mosaico IDEA  <── USB serial (JSON lines) ──>  laptop browser (Web Serial)  <── HTTPS ──>  DemenCare backend
                └─ or Wi-Fi HTTP polling (fallback) ───────────────────────────────────────>  /api/demencare/device/*
```

## What the IDEA must do (in priority order)

1. **Show the screen the backend asks for** (480 × 480, large text, high contrast, no small controls).
2. **Send touch actions** (Done / Later / Help on a reminder; whole-screen tap = "talk").
3. **Scan photo memory cards**: read a QR code from the Camera Module (left slot) and send its text.
4. (Stretch) **Presence**: simple frame-difference motion; send `presence` at most once every 30 s.

Camera frames stay on the device. Never store or send images.

## Transport A (preferred): USB serial, newline-delimited JSON

- 115200 baud, one JSON object per line, UTF-8, `\n` terminated.
- The laptop app (`components/BoardSerialPanel.tsx`) opens the port with Web Serial, writes
  host→device lines and forwards device→host lines to the backend.
- Ignore lines you cannot parse. Non-JSON log lines are fine; the bridge ignores them.

### Host → device

```json
{"t":"screen","v":7,"screen":{"kind":"home","title":"Saturday, 28 November","body":"Next: Aisyah visits at 4:00 PM","hint":"Touch me to talk"}}
{"t":"screen","v":8,"screen":{"kind":"reminder","event_id":"ev_3","title":"Morning medicine","body":"Mak, it is time for your morning medicine.","buttons":["done","later","help"]}}
{"t":"screen","v":9,"screen":{"kind":"answer","title":"Aisyah visits today at 4:00 PM","body":"Updated by Aisyah at 9:12 AM","status":"confirmed"}}
{"t":"screen","v":10,"screen":{"kind":"card","card_id":"DC-AISYAH","title":"Aisyah","body":"Your daughter. Visiting today at 4:00 PM."}}
{"t":"screen","v":11,"screen":{"kind":"call","title":"Calling Aisyah…","status":"ringing"}}
{"t":"listening","on":true}
{"t":"ping"}
```

Screen kinds and layout:

| kind | Layout |
| --- | --- |
| `home` | Big date/time (`title`), `body` below, `hint` at the bottom. Whole screen tap → `talk`. |
| `reminder` | Title, body, then 3 big buttons from `buttons` (`done` = "Done ✓" green, `later` = "Later" grey, `help` = "Help" orange). Tap → `touch` with `event_id`. |
| `answer` | Title large; body small. `status` `confirmed` = green bar, `stale`/`missing`/`conflicting` = amber bar. |
| `card` | Name (`title`) very large, `body` below. Teal frame. |
| `call` | Title; status pill: `ringing`, `connected`, `unanswered`, `ended`. |

`listening:true` shows a pulsing microphone icon in a corner until `listening:false`.
Only redraw when `v` increases.

### Device → host

```json
{"t":"hello","fw":"demencare-idea 0.1"}
{"t":"touch","action":"done","event_id":"ev_3"}
{"t":"touch","action":"talk"}
{"t":"card","id":"DC-AISYAH"}
{"t":"presence"}
{"t":"pong"}
```

- Send `hello` on boot and every 10 s until the first host line arrives.
- `card`: send the decoded QR text exactly. Debounce: the same id at most once every 5 s.
- Demo card QR texts: `DC-AISYAH`, `DC-AHMAD` (printable from the caregiver portal `/caregiver`).

## Transport B (fallback): Wi-Fi HTTP polling

Use only if the IDEA cannot read/write the USB serial console.

- `GET {BASE}/api/demencare/device/poll?since=<v>` → `{"v":12,"screen":{...},"listening":false}` (poll every 1 s).
- `POST {BASE}/api/demencare/device/events` with the same device→host JSON objects as above.
- `BASE` is the backend's public HTTPS URL (tunnel) or the laptop's LAN address.

## Suggested implementation notes

- Start from `projects/hello_world` (or `gsp_hello`) in esp-mosaico-vibe; GSP or LVGL is fine.
- Camera: `mosaico_module_camera` component / `camera_photo_app` example from esp-mosaico-bsp.
  Convert a downscaled frame to grayscale and decode with `espressif/quirc`.
- Keep the UI usable without the camera: if camera init fails, show the screens and keep running.
- Test in the simulator first, then install on the device.

## Acceptance

1. Sending the five example `screen` lines over serial shows the five layouts.
2. Tapping Done on a reminder prints `{"t":"touch","action":"done","event_id":"ev_3"}`.
3. Holding a printed `DC-AISYAH` QR code 15–30 cm from the camera prints `{"t":"card","id":"DC-AISYAH"}` within 2 s.
