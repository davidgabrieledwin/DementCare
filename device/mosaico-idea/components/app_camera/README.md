# Local QR scanner

A dedicated 24 KiB-stack task owns the left-slot camera and quirc decoder.
UYVY/YUYV/grey frames are downscaled to at most 640x480 and decoded locally.
Every borrowed frame is returned. No images are saved, logged or uploaded.
Only the exact decoded text is sent as a card event, limited to 255 UTF-8 bytes.
Eight recent texts have independent five-second debounce windows.

Camera failures are logged and retried at three-second intervals without
blocking the screen, touch, networking or retained-firmware services.

Before a software restart, a shutdown handler wakes the camera task, returns
its current frame, and releases the camera/DMA resources. The task retains its
small diagnostic context until reboot.

Iris RPC service 17476 (0x4444), method 1 returns frame counts, processed counts,
QR candidates, emitted-card counts, dimensions, luminance range and decode time.
Stage values are 0 initializing, 1 waiting for a frame, 2 decoding, 3 idle, and
4 unavailable. These diagnostics contain no image data.
