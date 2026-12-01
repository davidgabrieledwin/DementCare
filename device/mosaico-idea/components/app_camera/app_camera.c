// SPDX-License-Identifier: Apache-2.0
#include "app_camera.h"
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "cJSON.h"
#include "esp_log.h"
#include "esp_iris.h"
#include "esp_timer.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "mosaico_module_camera.h"
#include "quirc.h"

#define DEBOUNCE_US 5000000LL
#define RECENT_CARDS 8U
struct scanner {
    app_device_handle_t device;
    app_hello_handle_t controller;
    mosaico_camera_handle_t camera;
    struct quirc *decoder;
    struct quirc_code code;
    struct quirc_data decoded;
    unsigned next;
    unsigned width;
    unsigned height;
    atomic_uint frames;
    atomic_uint converted;
    atomic_uint candidates;
    atomic_uint decoded_count;
    atomic_uint stage;
    atomic_uint raw_width;
    atomic_uint raw_height;
    atomic_uint raw_size;
    atomic_uint raw_stride;
    atomic_uint low;
    atomic_uint high;
    atomic_uint decode_ms;
    atomic_bool stopping;
    atomic_bool stopped;
    TaskHandle_t task;
    struct {
        char text[256];
        int64_t time;
    } recent[RECENT_CARDS];
};
static const char *TAG = "demencare_qr";
static struct scanner *active_scanner;

static void preview_frame(struct scanner *scanner, const uint8_t *grey, unsigned width, unsigned height)
{
    if (!app_hello_preview_enabled(scanner->controller) || atomic_load(&scanner->frames) % 3U != 0) {
        return;
    }
    const unsigned w = 320, h = 180;
    size_t size = 14U + w * h * 4U + 8U;
    uint8_t *qoi = malloc(size);
    if (!qoi) {
        return;
    }
    memcpy(qoi, "qoif", 4);
    qoi[4] = 0; qoi[5] = 0; qoi[6] = 1; qoi[7] = 64;
    qoi[8] = 0; qoi[9] = 0; qoi[10] = 0; qoi[11] = 180;
    qoi[12] = 3; qoi[13] = 0;
    size_t offset = 14;
    for (unsigned y = 0; y < h; ++y) {
        for (unsigned x = 0; x < w; ++x) {
            uint8_t value = grey[(y * height / h) * width + x * width / w];
            qoi[offset++] = 0xfe;
            qoi[offset++] = value;
            qoi[offset++] = value;
            qoi[offset++] = value;
        }
    }
    memset(qoi + offset, 0, 8);
    qoi[size - 1] = 1;
    if (!app_hello_preview_image(scanner->controller, qoi, size)) {
        free(qoi);
    }
}

static void camera_shutdown(void)
{
    struct scanner *scanner = active_scanner;
    if (!scanner || atomic_load(&scanner->stopped)) {
        return;
    }
    atomic_store(&scanner->stopping, true);
    xTaskNotifyGive(scanner->task);
    for (unsigned wait = 0; wait < 250 && !atomic_load(&scanner->stopped); ++wait) {
        vTaskDelay(pdMS_TO_TICKS(20));
    }
    if (!atomic_load(&scanner->stopped)) {
        ESP_LOGW(TAG, "Camera shutdown did not finish before restart");
    }
}

static esp_err_t camera_diagnostic(const esp_iris_rpc_request_t *request, uint8_t *response,
                                   size_t capacity, size_t *size, void *ctx)
{
    (void)request;
    const struct scanner *scanner = ctx;
    int written = snprintf((char *)response, capacity,
                           "{\"frames\":%u,\"converted\":%u,\"candidates\":%u,\"decoded\":%u,\"stage\":%u,"
                           "\"width\":%u,\"height\":%u,\"bytes\":%u,\"stride\":%u,\"range\":[%u,%u],\"decode_ms\":%u}",
                           atomic_load(&scanner->frames), atomic_load(&scanner->converted),
                           atomic_load(&scanner->candidates), atomic_load(&scanner->decoded_count),
                           atomic_load(&scanner->stage), atomic_load(&scanner->raw_width),
                           atomic_load(&scanner->raw_height), atomic_load(&scanner->raw_size),
                           atomic_load(&scanner->raw_stride), atomic_load(&scanner->low),
                           atomic_load(&scanner->high), atomic_load(&scanner->decode_ms));
    if (written < 0 || (size_t)written >= capacity) {
        return ESP_ERR_INVALID_SIZE;
    }
    *size = (size_t)written;
    return ESP_OK;
}

static void emit_card(struct scanner *scanner)
{
    if (scanner->decoded.payload_len <= 0 || scanner->decoded.payload_len >= 256 ||
            memchr(scanner->decoded.payload, 0, scanner->decoded.payload_len)) {
        return;
    }
    scanner->decoded.payload[scanner->decoded.payload_len] = 0;
    const char *text = (const char *)scanner->decoded.payload;
    int64_t now = esp_timer_get_time();
    for (unsigned i = 0; i < RECENT_CARDS; ++i) {
        if (strcmp(scanner->recent[i].text, text) == 0 &&
                now - scanner->recent[i].time < DEBOUNCE_US) {
            return;
        }
    }
    cJSON *event = cJSON_CreateObject();
    if (!event) {
        return;
    }
    cJSON_AddStringToObject(event, "t", "card");
    cJSON_AddStringToObject(event, "id", text);
    char *line = cJSON_PrintUnformatted(event);
    if (line && app_device_emit(scanner->device, line)) {
        atomic_fetch_add(&scanner->decoded_count, 1);
        unsigned index = scanner->next++ % RECENT_CARDS;
        memcpy(scanner->recent[index].text, text, scanner->decoded.payload_len + 1);
        scanner->recent[index].time = now;
        ESP_LOGI(TAG, "QR decoded locally (%d text bytes)", scanner->decoded.payload_len);
    }
    cJSON_free(line);
    cJSON_Delete(event);
}

static void decode_frame(struct scanner *scanner, const mosaico_camera_frame_t *frame)
{
    int64_t started = esp_timer_get_time();
    atomic_fetch_add(&scanner->frames, 1);
    atomic_store(&scanner->raw_width, frame->width);
    atomic_store(&scanner->raw_height, frame->height);
    atomic_store(&scanner->raw_size, frame->size);
    atomic_store(&scanner->raw_stride, frame->bytes_per_line);
    unsigned scale = (frame->width + 639U) / 640U;
    unsigned height_scale = (frame->height + 479U) / 480U;
    if (height_scale > scale) {
        scale = height_scale;
    }
    if (!scale || !frame->data) {
        return;
    }
    unsigned width = frame->width / scale;
    unsigned height = frame->height / scale;
    bool grey = frame->pixel_format == V4L2_PIX_FMT_GREY;
    bool uyvy = frame->pixel_format == V4L2_PIX_FMT_UYVY;
    bool yuyv = frame->pixel_format == V4L2_PIX_FMT_YUYV;
    if ((!grey && !uyvy && !yuyv) || !width || !height) {
        return;
    }
    if (width != scanner->width || height != scanner->height) {
        if (quirc_resize(scanner->decoder, (int)width, (int)height) < 0) {
            return;
        }
        scanner->width = width;
        scanner->height = height;
    }
    int output_width, output_height;
    uint8_t *output = quirc_begin(scanner->decoder, &output_width, &output_height);
    size_t stride = frame->bytes_per_line ? frame->bytes_per_line : frame->width * (grey ? 1U : 2U);
    if (!output || stride * frame->height > frame->size) {
        return;
    }
    const uint8_t *input = frame->data;
    unsigned low = 255, high = 0;
    for (unsigned y = 0; y < height; ++y) {
        const uint8_t *row = input + y * scale * stride;
        for (unsigned x = 0; x < width; ++x) {
            uint8_t value = row[x * scale * (grey ? 1U : 2U) + (uyvy ? 1U : 0U)];
            output[y * width + x] = value;
            if (value < low) {
                low = value;
            }
            if (value > high) {
                high = value;
            }
        }
    }
    atomic_store(&scanner->low, low);
    atomic_store(&scanner->high, high);
    preview_frame(scanner, output, width, height);
    atomic_store(&scanner->stage, 2);
    quirc_end(scanner->decoder);
    atomic_fetch_add(&scanner->converted, 1);
    atomic_fetch_add(&scanner->candidates, (unsigned)quirc_count(scanner->decoder));
    for (int index = 0; index < quirc_count(scanner->decoder); ++index) {
        quirc_extract(scanner->decoder, index, &scanner->code);
        quirc_decode_error_t error = quirc_decode(&scanner->code, &scanner->decoded);
        if (error == QUIRC_ERROR_DATA_ECC) {
            quirc_flip(&scanner->code);
            error = quirc_decode(&scanner->code, &scanner->decoded);
        }
        if (error == QUIRC_SUCCESS) {
            emit_card(scanner);
        }
    }
    atomic_store(&scanner->decode_ms, (unsigned)((esp_timer_get_time() - started) / 1000));
}

static void camera_task(void *ctx)
{
    struct scanner *scanner = ctx;
    scanner->decoder = quirc_new();
    if (!scanner->decoder) {
        ESP_LOGW(TAG, "QR decoder unavailable; UI remains active");
        atomic_store(&scanner->stage, 4);
        atomic_store(&scanner->stopped, true);
        vTaskDelete(NULL);
        return;
    }
    while (!atomic_load(&scanner->stopping)) {
        if (!scanner->camera) {
            atomic_store(&scanner->stage, 0);
            mosaico_camera_config_t config = MOSAICO_CAMERA_DEFAULT_CONFIG();
            config.slot = MOSAICO_MODULE_MGR_SLOT_LEFT;
            config.pixel_format = V4L2_PIX_FMT_UYVY;
            config.frame_timeout_ms = 2000;
            esp_err_t result = mosaico_camera_new(&config, &scanner->camera);
            if (result == ESP_OK) {
                result = mosaico_camera_open(scanner->camera);
            }
            if (result == ESP_OK) {
                result = mosaico_camera_start_stream(scanner->camera);
            }
            if (result != ESP_OK) {
                atomic_store(&scanner->stage, 4);
                ESP_LOGW(TAG, "Camera unavailable (%s); UI remains active", esp_err_to_name(result));
                if (scanner->camera && mosaico_camera_del(scanner->camera) == ESP_OK) {
                    scanner->camera = NULL;
                }
                ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(3000));
                continue;
            }
            ESP_LOGI(TAG, "Left-slot QR scanner ready; images stay on device");
        }
        mosaico_camera_frame_t frame;
        atomic_store(&scanner->stage, 1);
        esp_err_t result = mosaico_camera_get_frame(scanner->camera, &frame);
        if (result == ESP_OK) {
            decode_frame(scanner, &frame);
            ESP_ERROR_CHECK_WITHOUT_ABORT(mosaico_camera_return_frame(scanner->camera, &frame));
        } else {
            vTaskDelay(pdMS_TO_TICKS(200));
        }
        atomic_store(&scanner->stage, 3);
        ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(100));
    }
    if (scanner->camera) {
        ESP_ERROR_CHECK_WITHOUT_ABORT(mosaico_camera_del(scanner->camera));
    }
    quirc_destroy(scanner->decoder);
    atomic_store(&scanner->stopped, true);
    ESP_LOGI(TAG, "Camera stopped before restart");
    vTaskDelete(NULL);
}

void app_camera_start(app_device_handle_t device, app_hello_handle_t controller)
{
    struct scanner *scanner = calloc(1, sizeof(*scanner));
    if (!scanner) {
        ESP_LOGW(TAG, "Camera memory unavailable; UI remains active");
        return;
    }
    scanner->device = device;
    scanner->controller = controller;
    if (xTaskCreate(camera_task, "dc_qr", 24576, scanner, 3, &scanner->task) != pdPASS) {
        ESP_LOGW(TAG, "Camera task unavailable; UI remains active");
        free(scanner);
        return;
    }
    active_scanner = scanner;
    ESP_ERROR_CHECK_WITHOUT_ABORT(esp_register_shutdown_handler(camera_shutdown));
    ESP_ERROR_CHECK_WITHOUT_ABORT(esp_iris_rpc_register(0x4444U, 1, camera_diagnostic, scanner));
}
