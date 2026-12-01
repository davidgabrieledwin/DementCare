// SPDX-License-Identifier: Apache-2.0
#include "app_device.h"
#include "app_config.h"
#include "demencare_config.h"
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "cJSON.h"
#include "esp_crt_bundle.h"
#include "esp_event.h"
#include "esp_http_client.h"
#include "esp_iris.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_netif_sntp.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "mbedtls/platform_util.h"

#define HOST_LINE_BYTES 4096U
#define EVENT_LINE_BYTES 1024U
#define RPC_SERVICE 0x4443U
struct app_device {
    QueueHandle_t incoming;
    QueueHandle_t outgoing;
    atomic_bool connected;
    atomic_uint version;
    atomic_uint polls;
    atomic_uint posted;
    char response[HOST_LINE_BYTES];
    char event[EVENT_LINE_BYTES];
    char url[512];
    size_t received;
    bool overflow;
};
static const char *TAG = "demencare_net";

static bool receive_line(void *ctx, char *line, size_t capacity)
{
    struct app_device *device = ctx;
    return capacity >= HOST_LINE_BYTES && xQueueReceive(device->incoming, line, 0) == pdTRUE;
}

bool app_device_emit(app_device_handle_t device, const char *line)
{
    if (!device || !line || strlen(line) >= EVENT_LINE_BYTES) {
        return false;
    }
    puts(line);
    char *copy = calloc(1, EVENT_LINE_BYTES);
    if (!copy) {
        return false;
    }
    memcpy(copy, line, strlen(line));
    bool sent = xQueueSend(device->outgoing, copy, 0) == pdTRUE;
    free(copy);
    if (!sent) {
        ESP_LOGW(TAG, "Event queue full");
    }
    return sent;
}

static void emit_line(void *ctx, const char *line)
{
    (void)app_device_emit(ctx, line);
}

static void wifi_event(void *ctx, esp_event_base_t base, int32_t id, void *data)
{
    (void)data;
    struct app_device *device = ctx;
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_START) {
        esp_wifi_connect();
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        atomic_store(&device->connected, false);
        esp_wifi_connect();
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        atomic_store(&device->connected, true);
        ESP_LOGI(TAG, "Wi-Fi connected; Transport B ready");
    }
}

static esp_err_t start_wifi(struct app_device *device)
{
    app_config_wifi_t credentials;
    esp_err_t result = app_config_load_wifi(&credentials);
    if (result != ESP_OK) {
        ESP_LOGW(TAG, "Configure Wi-Fi in Vibe Mode (%s)", esp_err_to_name(result));
        return result;
    }
    result = esp_netif_init();
    if (result == ESP_OK) {
        result = esp_event_loop_create_default();
        if (result == ESP_ERR_INVALID_STATE) {
            result = ESP_OK;
        }
    }
    if (result == ESP_OK && !esp_netif_create_default_wifi_sta()) {
        result = ESP_ERR_NO_MEM;
    }
    wifi_init_config_t *init = malloc(sizeof(*init));
    wifi_config_t *config = calloc(1, sizeof(*config));
    if (!init || !config) {
        result = ESP_ERR_NO_MEM;
    }
    if (result == ESP_OK) {
        *init = (wifi_init_config_t)WIFI_INIT_CONFIG_DEFAULT();
        result = esp_wifi_init(init);
    }
    if (result == ESP_OK) {
        /* ESP-IDF permits full-width SSIDs and 64-byte hexadecimal passwords. */
        memcpy(config->sta.ssid, credentials.ssid, strnlen(credentials.ssid, sizeof(config->sta.ssid)));
        memcpy(config->sta.password, credentials.password,
               strnlen(credentials.password, sizeof(config->sta.password)));
        result = esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, wifi_event, device);
    }
    if (result == ESP_OK) {
        result = esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, wifi_event, device);
    }
    if (result == ESP_OK) {
        result = esp_wifi_set_storage(WIFI_STORAGE_RAM);
    }
    if (result == ESP_OK) {
        result = esp_wifi_set_mode(WIFI_MODE_STA);
    }
    if (result == ESP_OK) {
        result = esp_wifi_set_config(WIFI_IF_STA, config);
    }
    if (result == ESP_OK) {
        result = esp_wifi_start();
    }
    if (result == ESP_OK) {
        esp_sntp_config_t clock_config = ESP_NETIF_SNTP_DEFAULT_CONFIG("pool.ntp.org");
        esp_err_t clock_result = esp_netif_sntp_init(&clock_config);
        if (clock_result != ESP_OK && clock_result != ESP_ERR_INVALID_STATE) {
            ESP_LOGW(TAG, "Clock sync unavailable: %s", esp_err_to_name(clock_result));
        }
    }
    mbedtls_platform_zeroize(&credentials, sizeof(credentials));
    if (config) {
        mbedtls_platform_zeroize(config, sizeof(*config));
    }
    free(config);
    free(init);
    return result;
}

static esp_err_t http_event(esp_http_client_event_t *event)
{
    struct app_device *device = event->user_data;
    if (event->event_id == HTTP_EVENT_ON_DATA && event->data_len > 0) {
        if (device->received + (size_t)event->data_len >= sizeof(device->response)) {
            device->overflow = true;
        } else {
            memcpy(device->response + device->received, event->data, event->data_len);
            device->received += event->data_len;
            device->response[device->received] = 0;
        }
    }
    return ESP_OK;
}

static bool request(struct app_device *device, const char *body)
{
    esp_http_client_config_t *config = calloc(1, sizeof(*config));
    if (!config) {
        return false;
    }
    *config = (esp_http_client_config_t) {
        .url = device->url,
        .timeout_ms = 2500,
        .crt_bundle_attach = esp_crt_bundle_attach,
        .event_handler = http_event,
        .user_data = device,
        .buffer_size = 1024,
        .method = body ? HTTP_METHOD_POST : HTTP_METHOD_GET,
    };
    esp_http_client_handle_t client = esp_http_client_init(config);
    free(config);
    if (!client) {
        return false;
    }
    device->received = 0;
    device->response[0] = 0;
    device->overflow = false;
    if (body) {
        esp_http_client_set_header(client, "Content-Type", "application/json");
        esp_http_client_set_post_field(client, body, (int)strlen(body));
    }
    esp_err_t result = esp_http_client_perform(client);
    int status = esp_http_client_get_status_code(client);
    esp_http_client_cleanup(client);
    return result == ESP_OK && status >= 200 && status < 300 && !device->overflow;
}

static void network_task(void *ctx)
{
    struct app_device *device = ctx;
    int64_t next_poll = 0;
    while (true) {
        if (!atomic_load(&device->connected)) {
            vTaskDelay(pdMS_TO_TICKS(200));
            continue;
        }
        if (xQueuePeek(device->outgoing, device->event, 0) == pdTRUE) {
            snprintf(device->url, sizeof(device->url), "%s/api/demencare/device/events", DEMENCARE_BASE_URL);
            if (request(device, device->event)) {
                xQueueReceive(device->outgoing, device->event, 0);
                atomic_fetch_add(&device->posted, 1);
            }
        }
        int64_t now = esp_timer_get_time();
        if (now >= next_poll) {
            next_poll = now + 1000000;
            snprintf(device->url, sizeof(device->url), "%s/api/demencare/device/poll?since=%u",
                     DEMENCARE_BASE_URL, atomic_load(&device->version));
            if (request(device, NULL)) {
                cJSON *message = cJSON_Parse(device->response);
                const cJSON *version = cJSON_GetObjectItemCaseSensitive(message, "v");
                if (cJSON_IsNumber(version) && version->valuedouble >= 0 &&
                        version->valuedouble <= UINT32_MAX &&
                        xQueueSend(device->incoming, device->response, 0) == pdTRUE) {
                    atomic_store(&device->version, (unsigned)version->valuedouble);
                    atomic_fetch_add(&device->polls, 1);
                }
                cJSON_Delete(message);
            }
        }
        vTaskDelay(pdMS_TO_TICKS(30));
    }
}

static esp_err_t diagnostic(const esp_iris_rpc_request_t *request_data, uint8_t *response,
                            size_t capacity, size_t *size, void *ctx)
{
    struct app_device *device = ctx;
    if (request_data->method_id == 1) {
        if (!request_data->payload_size || request_data->payload_size >= HOST_LINE_BYTES) {
            return ESP_ERR_INVALID_SIZE;
        }
        char *line = calloc(1, HOST_LINE_BYTES);
        if (!line) {
            return ESP_ERR_NO_MEM;
        }
        memcpy(line, request_data->payload, request_data->payload_size);
        bool sent = xQueueSend(device->incoming, line, 0) == pdTRUE;
        free(line);
        if (!sent) {
            return ESP_ERR_NO_MEM;
        }
        if (capacity < 16) {
            return ESP_ERR_INVALID_SIZE;
        }
        *size = (size_t)snprintf((char *)response, capacity, "{\"queued\":true}");
    } else {
        int written = snprintf((char *)response, capacity,
                               "{\"wifi\":%s,\"v\":%u,\"polls\":%u,\"posted\":%u,\"transport\":\"http\"}",
                               atomic_load(&device->connected) ? "true" : "false",
                               atomic_load(&device->version), atomic_load(&device->polls), atomic_load(&device->posted));
        if (written < 0 || (size_t)written >= capacity) {
            return ESP_ERR_INVALID_SIZE;
        }
        *size = (size_t)written;
    }
    return ESP_OK;
}

esp_err_t app_device_start(app_device_handle_t *out, app_hello_io_t *out_io)
{
    if (!out || !out_io) {
        return ESP_ERR_INVALID_ARG;
    }
    *out = NULL;
    struct app_device *device = calloc(1, sizeof(*device));
    if (!device) {
        return ESP_ERR_NO_MEM;
    }
    device->incoming = xQueueCreate(4, HOST_LINE_BYTES);
    device->outgoing = xQueueCreate(12, EVENT_LINE_BYTES);
    if (!device->incoming || !device->outgoing) {
        if (device->incoming) {
            vQueueDelete(device->incoming);
        }
        if (device->outgoing) {
            vQueueDelete(device->outgoing);
        }
        free(device);
        return ESP_ERR_NO_MEM;
    }
    *out_io = (app_hello_io_t) {
        .ctx = device, .receive = receive_line, .emit = emit_line
    };
    *out = device;
    esp_err_t result = start_wifi(device);
    if (result != ESP_OK) {
        ESP_LOGW(TAG, "Network unavailable; UI remains active: %s", esp_err_to_name(result));
    }
    ESP_ERROR_CHECK_WITHOUT_ABORT(esp_iris_rpc_register(RPC_SERVICE, 1, diagnostic, device));
    ESP_ERROR_CHECK_WITHOUT_ABORT(esp_iris_rpc_register(RPC_SERVICE, 2, diagnostic, device));
    if (xTaskCreate(network_task, "dc_http", 10240, device, 4, NULL) != pdPASS) {
        ESP_LOGE(TAG, "Network worker unavailable; UI remains active");
    }
    return ESP_OK;
}
