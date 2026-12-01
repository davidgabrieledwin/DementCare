# DemenCare device IDEA

ESP-Mosaico provides the 480x480 screen, touch controls and local QR scanner.
Voice is handled by the browser's Agora agent. This application retains the
official Vibe Mode firmware and installs only through the product update flow.

## Transport and backend URL

Transport B (Wi-Fi HTTP polling) is selected because USB belongs to ESP-Iris.
Change **only `components/app_device/include/demencare_config.h`** to switch
`DEMENCARE_BASE_URL` between the acceptance LAN server and the demo HTTPS tunnel.
Rebuild and use `iris app-update` after a URL-only change. HTTP and verified HTTPS
with the ESP certificate bundle are supported. Saved Vibe Mode Wi-Fi settings
are read through the public shared-settings API and applied in RAM.

Every second the device requests `/api/demencare/device/poll?since=<v>`.
Screen updates require a higher version and honor `changed:false`; listening
state is independent. Touch and QR JSON is posted to
`/api/demencare/device/events`. Events are also printed as JSON lines to the
product log stream. Never open the USB console while the Gateway owns it.

## Build and install

The workspace pins ESP-IDF `7b9cc1ac79f865983f59bb8ff3ff43eb74ff1dbe`
(6.2.0), ESP32-S31, GSP 1.5.1 and GSPC 0.6.1. SDK, Python and compiler tools
are private to this workspace under `.tools`. The short M: mapping points to
the workspace. The build helper sets process-local Windows long-path support
for dependency copies and integrity checks; it changes no machine policy.

From this application directory:

```powershell
./tools/build.ps1 doctor
./tools/build.ps1 build
```

From the workspace root, after simulator validation and a successful build:

```powershell
python mosaico.py iris status --all --json
python mosaico.py iris device-status --project projects/demencare --json
python mosaico.py iris system-update --project projects/demencare
```

The first installation includes the application and UI resources. System Update
preserves the immutable retained prefix and bootloader. For subsequent code-only
changes with identical partitions/resources, use `iris app-update`. Do not invoke
`recover`, native flashing or whole-flash erase for this task. The existing
device must already have a compatible retained firmware/layout.

Use `--skip-build` only when the complete `.irisfw` bundle already exists;
an ordinary application build does not create that bundle. On a first code-only
update from another host, enter the existing Vibe Mode with
`iris test enter-recovery` if live verification is required, then run app-update.
This transition does not reinstall Vibe Mode.

After a firmware update, fully power the device off and back on for camera
acceptance. The BSP documents leftover DMA state after software restarts; this
was reproduced during acceptance and a full power cycle restored capture.

## Simulator and checks

The same portable C controller runs on device and in the native simulator.
`DEMENCARE_INPUT_FILE` supplies newline-delimited host JSON; emitted events append
to `DEMENCARE_EVENTS_FILE`. The PC adapter never imports hardware drivers.

```powershell
python mosaico.py project sim --project projects/demencare --interactive
python projects/demencare/tools/verify_sim.py
```

Set the local host C compiler, GSP compiler and simulator on PATH or through their
documented environment overrides before preview. `tools/verify_sim.py` uses the
built backend, feeds the five layouts, taps real coordinates and checks Talk,
Done/Later/Help event IDs, ping/pong and stale-version rejection. Evidence is in
`build-sim/evidence/`. `tools/make_scene.py` regenerates the authored scene.

For device acceptance, fire `med_morning` through the backend reminders endpoint,
tap Done on the physical screen, and verify the backend records that event.
Present QR text `DC-AISYAH` to the left-slot camera. Verify a card event within
two seconds and no repeat of the same card inside five seconds. Simulator
results do not substitute for these physical checks.

## Camera privacy and failure behaviour

The camera task converts transient camera frames to grayscale and decodes QR
locally. It never stores, logs or transmits images. Only decoded text is sent.
Eight recent texts have separate five-second debounce windows. A camera failure
leaves screen, touch, polling and retained-firmware services running.

## Components

- `app_hello`: shared UI controller and JSON protocol; its legacy component name
  is retained from the official template.
- `app_device`: queue boundaries, Wi-Fi lifecycle, HTTP polling/events and diagnostics.
- `app_camera`: independent left-slot camera and QR decoding task.
- `app_display`: official BSP/GSP display and touch integration.
- `app_config`: read-only shared Wi-Fi settings adapter.
- `main`: composition and startup only.

Generated UI, binaries, SDKs and local credentials stay out of source control.
