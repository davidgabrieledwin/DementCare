# Portable DemenCare UI controller

Owns five layouts, versioned JSON parsing, listening animation and touch actions.
Uses GSP's generated scene API and cJSON. It has no BSP, FreeRTOS, network or
device-storage dependencies. Device and native simulator use the same source.

The composition root supplies `app_hello_io_t` with nonblocking receive/emit
callbacks and a context that outlives the controller. A 100 ms UI timer drains
up to eight lines, applies valid screen versions, and sends hello every ten
seconds until a recognized host message arrives. The current screen and event
ID are controller-owned. UI updates and callbacks have one GSP-loop owner;
other tasks communicate exclusively through the IO queues.

`app_hello_create` allocates the controller and installs callbacks. Keep the UI
alive through `app_hello_destroy`; quiesce dispatch before destruction. Snapshots
are read only on the UI loop or after dispatch stops. Buffers and timer state are
private. Invalid JSON, unknown screen kinds and stale versions do not replace
the current screen. All operations check GSP errors and expose the latest error
through `app_hello_read`. No functions are ISR-safe.

Scenes and fonts are authored in `ui/`; generated bindings remain in build
directories. The native adapter uses JSON-lines files only at the platform
boundary. Use `tools/verify_sim.py` for the actual native input flow.
