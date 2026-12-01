// SPDX-License-Identifier: Apache-2.0
#include "app_hello.h"
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "bundle_gsp.h"
#include "cJSON.h"

#define UI_TICK_MS 100U
struct app_hello {
    esp_gsp_handle_t ui;
    app_hello_io_t io;
    void *timer;
    uint32_t version;
    uint32_t elapsed;
    bool received;
    bool listening;
    bool pulse;
    bool reminder;
    bool home;
    atomic_bool preview;
    unsigned buttons;
    char event_id[128];
    char line[4096];
    char title[384];
    char body[1024];
    char hint[256];
    esp_gsp_err_t last_error;
};

static void remember(struct app_hello *state, esp_gsp_err_t err)
{
    if (err != ESP_GSP_OK) {
        state->last_error = err;
    }
}

static const char *string(const cJSON *object, const char *key)
{
    const cJSON *value = cJSON_GetObjectItemCaseSensitive(object, key);
    return cJSON_IsString(value) && value->valuestring ? value->valuestring : "";
}

/* Whole-word wrapping preserves explicit line breaks and UTF-8 code points. */
static void wrap(char *out, size_t capacity, const char *input, unsigned columns)
{
    size_t used = 0;
    unsigned column = 0;
    while (*input && used + 5 < capacity) {
        if (*input == '\n') {
            out[used++] = *input++;
            column = 0;
            continue;
        }
        if (*input == ' ') {
            const char *word = input + 1;
            unsigned length = 0;
            while (*word && *word != ' ' && *word != '\n') {
                if (((unsigned char) * word++ & 0xc0) != 0x80) {
                    ++length;
                }
            }
            if (column && column + 1 + length > columns) {
                out[used++] = '\n';
                column = 0;
                ++input;
                continue;
            }
        }
        unsigned char first = (unsigned char) * input;
        unsigned width = first < 0x80 ? 1 : (first < 0xe0 ? 2 : (first < 0xf0 ? 3 : 4));
        for (unsigned copied = 0; *input && copied < width && used + 1 < capacity; ++copied) {
            out[used++] = *input++;
        }
        ++column;
    }
    out[used] = 0;
}

static void emit(struct app_hello *state, cJSON *message)
{
    if (!message) {
        return;
    }
    char *line = cJSON_PrintUnformatted(message);
    if (line) {
        if (state->io.emit) {
            state->io.emit(state->io.ctx, line);
        }
        cJSON_free(line);
    }
    cJSON_Delete(message);
}

static void hello(struct app_hello *state)
{
    cJSON *message = cJSON_CreateObject();
    if (message) {
        cJSON_AddStringToObject(message, "t", "hello");
        cJSON_AddStringToObject(message, "fw", "demencare-idea 0.1");
    }
    emit(state, message);
}

static void set_preview(struct app_hello *state, bool enabled)
{
    atomic_store(&state->preview, enabled);
    remember(state, gsp_dc_preview_panel_set_visible(state->ui, enabled));
    remember(state, gsp_dc_preview_image_set_visible(state->ui, enabled));
    remember(state, gsp_dc_preview_back_set_visible(state->ui, enabled));
    remember(state, gsp_dc_preview_title_set_text(state->ui, enabled ? "Scan a memory card" : ""));
    remember(state, gsp_dc_preview_guide_set_text(state->ui, enabled ? "Keep the whole QR in view" : ""));
    remember(state, gsp_dc_preview_back_label_set_text(state->ui, enabled ? "Back" : ""));
    remember(state, gsp_dc_scan_set_visible(state->ui, state->home && !enabled));
    remember(state, gsp_dc_scan_label_set_text(state->ui, state->home && !enabled ? "Scan Card" : ""));
}

static void show_screen(struct app_hello *state, const cJSON *screen)
{
    const char *kind = string(screen, "kind");
    state->home = strcmp(kind, "home") == 0;
    if (!state->home && atomic_load(&state->preview)) {
        set_preview(state, false);
    }
    bool card = strcmp(kind, "card") == 0;
    bool answer = strcmp(kind, "answer") == 0;
    bool call = strcmp(kind, "call") == 0;
    state->reminder = strcmp(kind, "reminder") == 0;
    snprintf(state->event_id, sizeof(state->event_id), "%s", string(screen, "event_id"));
    wrap(state->title, sizeof(state->title), string(screen, "title"), card ? 15 : 19);
    wrap(state->body, sizeof(state->body), string(screen, "body"), 30);
    snprintf(state->hint, sizeof(state->hint), "%s", string(screen, "hint"));
    remember(state, gsp_dc_title_set_text(state->ui, card ? "" : state->title));
    remember(state, gsp_dc_card_title_set_text(state->ui, state->title));
    remember(state, gsp_dc_body_set_text(state->ui, state->body));
    remember(state, gsp_dc_hint_set_text(state->ui, (state->reminder || call) ? "" : state->hint));
    remember(state, gsp_dc_card_title_set_visible(state->ui, card));
    remember(state, gsp_dc_card_frame_set_visible(state->ui, card));
    bool confirmed = strcmp(string(screen, "status"), "confirmed") == 0;
    remember(state, gsp_dc_green_bar_set_visible(state->ui, answer && confirmed));
    remember(state, gsp_dc_amber_bar_set_visible(state->ui, answer && !confirmed));
    remember(state, gsp_dc_call_pill_set_visible(state->ui, call));
    remember(state, gsp_dc_call_status_set_text(state->ui, string(screen, "status")));
    state->buttons = 0;
    const cJSON *buttons = cJSON_GetObjectItemCaseSensitive(screen, "buttons");
    const cJSON *button = NULL;
    cJSON_ArrayForEach(button, buttons) {
        if (cJSON_IsString(button)) {
            if (strcmp(button->valuestring, "done") == 0) {
                state->buttons |= 1;
            } else if (strcmp(button->valuestring, "later") == 0) {
                state->buttons |= 2;
            } else if (strcmp(button->valuestring, "help") == 0) {
                state->buttons |= 4;
            }
        }
    }
    remember(state, gsp_dc_done_set_visible(state->ui, state->reminder && (state->buttons & 1)));
    remember(state, gsp_dc_later_set_visible(state->ui, state->reminder && (state->buttons & 2)));
    remember(state, gsp_dc_help_set_visible(state->ui, state->reminder && (state->buttons & 4)));
    remember(state, gsp_dc_done_label_set_text(state->ui, state->reminder && (state->buttons & 1) ? "Done ✓" : ""));
    remember(state, gsp_dc_later_label_set_text(state->ui, state->reminder && (state->buttons & 2) ? "Later" : ""));
    remember(state, gsp_dc_help_label_set_text(state->ui, state->reminder && (state->buttons & 4) ? "Help" : ""));
    set_preview(state, atomic_load(&state->preview));
    fprintf(stderr, "DemenCare screen v=%lu kind=%s\n", (unsigned long)state->version, kind);
}

static void receive(struct app_hello *state, const char *line)
{
    cJSON *message = cJSON_Parse(line);
    if (!cJSON_IsObject(message)) {
        cJSON_Delete(message);
        return;
    }
    const char *type = string(message, "t");
    const cJSON *screen = cJSON_GetObjectItemCaseSensitive(message, "screen");
    const cJSON *version = cJSON_GetObjectItemCaseSensitive(message, "v");
    bool poll = !*type && cJSON_IsNumber(version);
    bool unchanged = cJSON_IsFalse(cJSON_GetObjectItemCaseSensitive(message, "changed"));
    if ((strcmp(type, "screen") == 0 || (poll && !unchanged)) && cJSON_IsObject(screen) &&
            cJSON_IsNumber(version) && version->valuedouble > state->version &&
            version->valuedouble <= UINT32_MAX) {
        const char *kind = string(screen, "kind");
        if (strcmp(kind, "home") == 0 || strcmp(kind, "reminder") == 0 ||
                strcmp(kind, "answer") == 0 || strcmp(kind, "card") == 0 || strcmp(kind, "call") == 0) {
            state->version = (uint32_t)version->valuedouble;
            show_screen(state, screen);
            state->received = true;
        }
    }
    if (strcmp(type, "listening") == 0 || poll) {
        const cJSON *on = cJSON_GetObjectItemCaseSensitive(message, poll ? "listening" : "on");
        if (cJSON_IsBool(on)) {
            bool next = cJSON_IsTrue(on);
            if (state->listening != next) {
                remember(state, gsp_dc_microphone_set_visible(state->ui, next));
            }
            state->listening = next;
            state->received = true;
        }
    } else if (strcmp(type, "ping") == 0) {
        state->received = true;
        cJSON *pong = cJSON_CreateObject();
        if (pong) {
            cJSON_AddStringToObject(pong, "t", "pong");
        }
        emit(state, pong);
    }
    cJSON_Delete(message);
}

static void tick(esp_gsp_handle_t ui, void *ctx)
{
    struct app_hello *state = ctx;
    state->elapsed += UI_TICK_MS;
    for (unsigned i = 0; i < 8 && state->io.receive &&
            state->io.receive(state->io.ctx, state->line, sizeof(state->line)); ++i) {
        receive(state, state->line);
    }
    if (state->listening && state->elapsed % 500U == 0) {
        state->pulse = !state->pulse;
        remember(state, gsp_dc_microphone_set_visible(ui, state->pulse));
    }
    if (!state->received && state->elapsed % 10000U == 0) {
        hello(state);
    }
}

static void touch(esp_gsp_handle_t ui, const esp_gsp_event_t *event, void *ctx)
{
    (void)ui;
    struct app_hello *state = ctx;
    const char *action = NULL;
    if (gsp_dc_event_is_preview_back(event)) {
        set_preview(state, false);
        return;
    }
    if (state->home && gsp_dc_event_is_scan(event)) {
        set_preview(state, true);
        return;
    }
    if (atomic_load(&state->preview)) {
        return;
    }
    if (state->reminder) {
        if (gsp_dc_event_is_done(event) && (state->buttons & 1)) {
            action = "done";
        } else if (gsp_dc_event_is_later(event) && (state->buttons & 2)) {
            action = "later";
        } else if (gsp_dc_event_is_help(event) && (state->buttons & 4)) {
            action = "help";
        }
        if (!state->event_id[0]) {
            return;
        }
    } else if (gsp_dc_event_is_talk(event)) {
        action = "talk";
    }
    if (!action) {
        return;
    }
    cJSON *message = cJSON_CreateObject();
    if (message) {
        cJSON_AddStringToObject(message, "t", "touch");
        cJSON_AddStringToObject(message, "action", action);
        if (state->reminder) {
            cJSON_AddStringToObject(message, "event_id", state->event_id);
        }
    }
    emit(state, message);
}

esp_gsp_err_t app_hello_create(esp_gsp_handle_t ui, const app_hello_io_t *io,
                               app_hello_handle_t *out_handle)
{
    if (!ui || !io || !out_handle) {
        return ESP_GSP_ERR_INVALID_ARG;
    }
    *out_handle = NULL;
    struct app_hello *state = calloc(1, sizeof(*state));
    if (!state) {
        return ESP_GSP_ERR_NO_MEM;
    }
    state->ui = ui;
    state->io = *io;
    cJSON *initial = cJSON_Parse("{\"kind\":\"home\",\"title\":\"DemenCare\",\"body\":\"Touch the screen to talk.\",\"hint\":\"Your daily companion\"}");
    if (!initial) {
        free(state);
        return ESP_GSP_ERR_NO_MEM;
    }
    show_screen(state, initial);
    cJSON_Delete(initial);
    remember(state, gsp_dc_microphone_set_visible(ui, false));
    remember(state, esp_gsp_on_event(ui, touch, state));
    state->timer = esp_gsp_timer_create(ui, UI_TICK_MS, tick, state);
    if (!state->timer || state->last_error != ESP_GSP_OK) {
        if (state->timer) {
            esp_gsp_timer_delete(ui, state->timer);
        }
        esp_gsp_on_event(ui, NULL, NULL);
        free(state);
        return ESP_GSP_ERR_NO_MEM;
    }
    hello(state);
    *out_handle = state;
    return ESP_GSP_OK;
}

esp_gsp_err_t app_hello_read(app_hello_handle_t state, app_hello_snapshot_t *out)
{
    if (!state || !out) {
        return ESP_GSP_ERR_INVALID_ARG;
    }
    *out = (app_hello_snapshot_t) {
        .version = state->version, .last_error = state->last_error
    };
    return ESP_GSP_OK;
}

bool app_hello_preview_enabled(app_hello_handle_t state)
{
    return state && atomic_load(&state->preview);
}

bool app_hello_preview_image(app_hello_handle_t state, void *qoi, size_t size)
{
    if (state && atomic_load(&state->preview) &&
            gsp_dc_preview_image_set_image(state->ui, qoi, size) == ESP_GSP_OK) {
        free(qoi); /* The typed image setter copied the encoded payload. */
        return true;
    }
    return false;
}

esp_gsp_err_t app_hello_destroy(app_hello_handle_t *handle)
{
    if (!handle) {
        return ESP_GSP_ERR_INVALID_ARG;
    }
    if (*handle) {
        esp_gsp_err_t err = esp_gsp_on_event((*handle)->ui, NULL, NULL);
        if (err == ESP_GSP_OK && (*handle)->timer) {
            err = esp_gsp_timer_delete((*handle)->ui, (*handle)->timer);
        }
        if (err != ESP_GSP_OK) {
            return err;
        }
        free(*handle);
        *handle = NULL;
    }
    return ESP_GSP_OK;
}
