// SPDX-License-Identifier: Apache-2.0
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "app_hello.h"
#include "gsp_sim_bridge.h"

/* The bridge ABI has no caller context. Keep only its owned opaque handle here. */
static struct {
    app_hello_handle_t controller;
    const char *input_path;
    const char *events_path;
    const char *preview_path;
    void *preview_timer;
    bool preview_loaded;
    long input_offset;
} backend;

static void synthetic_preview(esp_gsp_handle_t ui, void *ctx)
{
    (void)ui;
    (void)ctx;
    if (!app_hello_preview_enabled(backend.controller)) {
        backend.preview_loaded = false;
        return;
    }
    if (!backend.preview_path || backend.preview_loaded) {
        return;
    }
    FILE *input = fopen(backend.preview_path, "rb");
    if (!input) {
        return;
    }
    fseek(input, 0, SEEK_END);
    long length = ftell(input);
    rewind(input);
    void *bytes = length > 0 && length < 1048576 ? malloc((size_t)length) : NULL;
    if (bytes && fread(bytes, 1, (size_t)length, input) == (size_t)length &&
            app_hello_preview_image(backend.controller, bytes, (size_t)length)) {
        backend.preview_loaded = true;
        fprintf(stderr, "Synthetic preview accepted\n");
    } else {
        free(bytes);
    }
    fclose(input);
}

static bool read_line(void *ctx, char *line, size_t capacity)
{
    (void)ctx;
    if (!backend.input_path) {
        return false;
    }
    FILE *input = fopen(backend.input_path, "rb");
    if (!input) {
        return false;
    }
    fseek(input, backend.input_offset, SEEK_SET);
    bool ready = fgets(line, (int)capacity, input) != NULL;
    if (ready && strchr(line, '\n')) {
        backend.input_offset = ftell(input);
    } else {
        ready = false;
    }
    fclose(input);
    return ready;
}

static void emit_line(void *ctx, const char *line)
{
    (void)ctx;
    fprintf(stderr, "%s\n", line);
    if (backend.events_path) {
        FILE *output = fopen(backend.events_path, "ab");
        if (output) {
            fprintf(output, "%s\n", line);
            fclose(output);
        }
    }
}

esp_gsp_err_t gsp_bridge_app_init(esp_gsp_handle_t ui)
{
    backend.input_path = getenv("DEMENCARE_INPUT_FILE");
    backend.events_path = getenv("DEMENCARE_EVENTS_FILE");
    backend.preview_path = getenv("DEMENCARE_PREVIEW_FILE");
    app_hello_io_t io = {.receive = read_line, .emit = emit_line};
    esp_gsp_err_t result = app_hello_create(ui, &io, &backend.controller);
    if (result == ESP_GSP_OK) {
        backend.preview_timer = esp_gsp_timer_create(ui, 200, synthetic_preview, NULL);
    }
    return result;
}

void gsp_bridge_app_deinit(esp_gsp_handle_t ui)
{
    (void)ui;
    if (backend.preview_timer) {
        esp_gsp_timer_delete(ui, backend.preview_timer);
    }
    app_hello_snapshot_t snapshot;
    if (app_hello_read(backend.controller, &snapshot) == ESP_GSP_OK) {
        fprintf(stderr, "demencare_backend: version=%u, last_error=%d\n",
                (unsigned)snapshot.version, (int)snapshot.last_error);
    }
    /* The bridge calls deinit after poll exits; no callbacks can use the state. */
    const esp_gsp_err_t err = app_hello_destroy(&backend.controller);
    if (err != ESP_GSP_OK) {
        fprintf(stderr, "hello_backend: cleanup failed (%d)\n", err);
    }
}
