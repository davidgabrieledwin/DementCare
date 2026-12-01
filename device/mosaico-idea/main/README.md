# Device composition root

Starts NVS and retained-firmware services, opens the official UI resource bundle,
initializes display/touch, attaches screen mirroring, then composes the device
transport, portable UI controller and independent camera scanner. It exports
no interfaces and owns only opaque service handles until reboot.

The UI remains usable if Wi-Fi or camera startup fails. Missing or invalid saved
Wi-Fi settings are reported without erasing settings. Camera images remain on
device. Component dependencies are explicit in CMake; `main` contains no drawing,
protocol parsing or camera-processing logic.
