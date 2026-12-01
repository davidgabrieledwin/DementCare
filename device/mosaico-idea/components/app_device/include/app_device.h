// SPDX-License-Identifier: Apache-2.0
#pragma once
#include "app_hello.h"
#include "esp_err.h"
typedef struct app_device *app_device_handle_t;
/* Create queues and a polling worker. Uses saved Vibe Wi-Fi in RAM only.
 * The returned service and IO callbacks live until reboot. Never owns raw USB. */
esp_err_t app_device_start(app_device_handle_t *out, app_hello_io_t *out_io);
/* Thread-safe, nonblocking event enqueue. Emits exact JSON to logs as well.
 * False means the bounded queue is full or the message is too large. */
bool app_device_emit(app_device_handle_t device, const char *line);
