# Device voice

Board-specific PCM/I2S settings are adapted from junlon2006/mybot-esp32s31:
16 kHz, stereo hardware slots, slot-zero microphone, mono speaker copies,
MCLK256 and 60 ms RTSA PCM frames. The original RISC-V RTSA library and AOSL
S31 adapter remain unchanged in the isolated reference checkout.

The backend voice-start response and RTC token remain in RAM and are not logged.
Screen polling, touch and local QR capture run independently. Voice setup failures
are reported by diagnostic RPC 17477 method 1 and leave the existing UI running.

This initial integration suppresses microphone transmission during speaker output
to prevent acoustic feedback. ESP-SR local AEC is not yet linked; full duplex
barge-in is pending. The reference full application pins ESP-IDF 6.1, while
the retained IDEA SDK requires the pinned 6.2 toolchain.
