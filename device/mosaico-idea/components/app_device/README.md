# Device transport

Transport B is selected because the retained product assigns USB to ESP-Iris.
`demencare_config.h` contains the single backend URL. HTTP and verified HTTPS
are supported. Saved Vibe Wi-Fi credentials are consumed through app_config
with WIFI_STORAGE_RAM, never copied to another persistent store.

The network worker owns HTTP and its buffers. Bounded FreeRTOS queues transfer
screen JSON to the UI loop and events from touch/camera to the worker. Failed
event requests retain the queue head for retry. The UI never waits on HTTP.
Camera pixels never enter this component.

Diagnostic Iris RPC service 17475 (0x4443), method 1 accepts the brief's UTF-8
host JSON and queues it for the same controller. This is a test input through
the existing Gateway, not a second USB console. Method 2 returns network counters.
Use only mosaico.py to invoke it. These diagnostics do not report UI acceptance.
