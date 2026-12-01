// SPDX-License-Identifier: Apache-2.0
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "esp_gsp.h"

typedef struct app_hello *app_hello_handle_t;
typedef struct {
    void *ctx;
    bool (*receive)(void *ctx, char *line, size_t capacity);
    void (*emit)(void *ctx, const char *line);
} app_hello_io_t;
typedef struct {
    uint32_t version;
    esp_gsp_err_t last_error;
} app_hello_snapshot_t;

/* Owns a controller; IO callbacks are nonblocking and outlive the controller.
 * All GSP changes occur on the UI timer/event loop. */
esp_gsp_err_t app_hello_create(esp_gsp_handle_t ui, const app_hello_io_t *io,
                               app_hello_handle_t *out_handle);
/* Read on the UI loop or after dispatch stops. */
esp_gsp_err_t app_hello_read(app_hello_handle_t handle, app_hello_snapshot_t *out);
/* Thread-safe camera sink. Accepted QOI storage transfers to the UI; on false
 * the caller retains ownership. Frames stay in RAM on the device. */
bool app_hello_preview_enabled(app_hello_handle_t handle);
bool app_hello_preview_image(app_hello_handle_t handle, void *qoi, size_t size);
/* Quiesce dispatch before destroying; the borrowed UI must remain alive. */
esp_gsp_err_t app_hello_destroy(app_hello_handle_t *handle);
