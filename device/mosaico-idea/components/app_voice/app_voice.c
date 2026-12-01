// SPDX-License-Identifier: Apache-2.0
/* PCM/ES8311 configuration adapted from junlon2006/mybot-esp32s31 (Apache-2.0). */
#include "app_voice.h"
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "agora_rtc_api.h"
#include "api/aosl.h"
#include "bsp/esp_mosaico.h"
#include "cJSON.h"
#include "driver/i2s_std.h"
#include "esp_codec_dev_defaults.h"
#include "esp_check.h"
#include "esp_crt_bundle.h"
#include "esp_http_client.h"
#include "esp_iris.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/stream_buffer.h"
#include "freertos/idf_additions.h"
#include "esp_heap_caps.h"
#include "esp_attr.h"

#define SAMPLES 960U
static const char *TAG = "demencare_voice";
EXT_RAM_BSS_ATTR static struct {
    char base[256], app_id[65], channel[128], token[4096], response[8192];
    size_t received;
    atomic_uint stage, sent, played, last_remote_ms, mic_peak;
    atomic_int error;
    atomic_bool joined, requested;
    connection_id_t connection;
    StreamBufferHandle_t playback;
    i2s_chan_handle_t tx, rx;
    esp_codec_dev_handle_t codec;
} voice;

static esp_err_t diagnostic(const esp_iris_rpc_request_t *request, uint8_t *response,
                            size_t capacity, size_t *size, void *ctx)
{
    (void)request; (void)ctx;
    int written = snprintf((char *)response, capacity,
                           "{\"stage\":%u,\"joined\":%s,\"sent\":%u,\"played\":%u,\"mic_peak\":%u,\"error\":%d}",
                           atomic_load(&voice.stage), atomic_load(&voice.joined) ? "true" : "false",
                           atomic_load(&voice.sent), atomic_load(&voice.played),
                           atomic_load(&voice.mic_peak), atomic_load(&voice.error));
    if (written < 0 || (size_t)written >= capacity) {
        return ESP_ERR_INVALID_SIZE;
    }
    *size = (size_t)written;
    return ESP_OK;
}

static void joined(connection_id_t connection, uint32_t uid, int elapsed)
{
    (void)connection; (void)uid; (void)elapsed;
    atomic_store(&voice.joined, true);
    atomic_store(&voice.stage, 4);
    ESP_LOGI(TAG, "Device RTC voice joined as uid 7001");
}
static void lost(connection_id_t connection)
{
    (void)connection;
    atomic_store(&voice.joined, false);
}
static void rtc_error(connection_id_t connection, int error, const char *message)
{
    (void)connection; (void)message;
    atomic_store(&voice.error, error);
    ESP_LOGW(TAG, "RTC status error %d", error);
}
static void audio(connection_id_t connection, uint32_t uid, uint16_t timestamp,
                  const void *data, size_t size, const audio_frame_info_t *info)
{
    (void)connection; (void)uid; (void)timestamp;
    if (voice.playback && info && info->data_type == AUDIO_DATA_TYPE_PCM && size && !(size & 1U)) {
        const int16_t *pcm = data;
        bool active = false;
        for (size_t i = 0; i < size / 2; ++i) {
            if (abs(pcm[i]) > 240) {
                active = true;
                break;
            }
        }
        if (active) {
            atomic_store(&voice.last_remote_ms, (unsigned)(esp_timer_get_time() / 1000));
        }
        (void)xStreamBufferSend(voice.playback, data, size, 0);
    }
}

static esp_err_t audio_start(void)
{
    ESP_RETURN_ON_ERROR(bsp_i2c_init(), TAG, "shared I2C unavailable");
    ESP_RETURN_ON_ERROR(bsp_power_set_codec_3v3(true), TAG, "codec power unavailable");
    i2s_chan_config_t channels = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
    channels.dma_desc_num = 6;
    channels.dma_frame_num = 240;
    channels.auto_clear_after_cb = true;
    ESP_RETURN_ON_ERROR(i2s_new_channel(&channels, &voice.tx, &voice.rx), TAG, "I2S channels");
    i2s_std_config_t bus = {
        .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(16000),
        .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO),
        .gpio_cfg = {
            .mclk = BSP_AUDIO_I2S_MCLK, .bclk = BSP_AUDIO_I2S_SCLK,
            .ws = BSP_AUDIO_I2S_LRCLK, .dout = BSP_AUDIO_I2S_SDOUT, .din = BSP_AUDIO_I2S_DSIN
        },
    };
    ESP_RETURN_ON_ERROR(i2s_channel_init_std_mode(voice.tx, &bus), TAG, "I2S TX");
    ESP_RETURN_ON_ERROR(i2s_channel_init_std_mode(voice.rx, &bus), TAG, "I2S RX");
    audio_codec_i2c_cfg_t control = {.addr = BSP_AUDIO_CODEC_I2C_ADDR, .bus_handle = bsp_i2c_get_handle()};
    const audio_codec_ctrl_if_t *ctrl = audio_codec_new_i2c_ctrl(&control);
    const audio_codec_gpio_if_t *gpio = audio_codec_new_gpio();
    es8311_codec_cfg_t config = {.ctrl_if = ctrl, .gpio_if = gpio,
                                 .codec_mode = ESP_CODEC_DEV_WORK_MODE_BOTH, .pa_pin = BSP_AUDIO_PA_CTRL,
                                 .master_mode = false, .use_mclk = true, .digital_mic = false, .no_dac_ref = true,
                                 .mclk_div = 256, .hw_gain = {.pa_voltage = 5.0f, .codec_dac_voltage = 3.3f}
                                };
    const audio_codec_if_t *codec = es8311_codec_new(&config);
    audio_codec_i2s_cfg_t data_config = {.port = I2S_NUM_0, .tx_handle = voice.tx, .rx_handle = voice.rx};
    const audio_codec_data_if_t *data = audio_codec_new_i2s_data(&data_config);
    if (!ctrl || !gpio || !codec || !data) {
        return ESP_ERR_NO_MEM;
    }
    esp_codec_dev_cfg_t device = {.dev_type = ESP_CODEC_DEV_TYPE_IN_OUT, .codec_if = codec, .data_if = data};
    voice.codec = esp_codec_dev_new(&device);
    esp_codec_dev_sample_info_t sample = {.sample_rate = 16000, .channel = 2, .bits_per_sample = 16, .mclk_multiple = 256};
    if (!voice.codec || esp_codec_dev_open(voice.codec, &sample) != ESP_CODEC_DEV_OK) {
        return ESP_FAIL;
    }
    esp_codec_dev_set_in_gain(voice.codec, 24.0f);
    esp_codec_dev_set_out_vol(voice.codec, 65);
    return ESP_OK;
}

static void speaker_task(void *ctx)
{
    (void)ctx;
    int16_t *mono = heap_caps_malloc(SAMPLES * 2, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    int16_t *stereo = heap_caps_malloc(SAMPLES * 4, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!mono || !stereo) {
        vTaskDeleteWithCaps(NULL);
        return;
    }
    while (true) {
        size_t bytes = xStreamBufferReceive(voice.playback, mono, SAMPLES * 2, pdMS_TO_TICKS(100));
        for (size_t i = 0; i < bytes / 2; i++) {
            stereo[i * 2] = mono[i];
            stereo[i * 2 + 1] = mono[i];
        }
        size_t written = 0;
        if (bytes && i2s_channel_write(voice.tx, stereo, bytes * 2, &written, 120) == ESP_OK) {
            atomic_fetch_add(&voice.played, 1);
        }
    }
}

static esp_err_t http_event(esp_http_client_event_t *event)
{
    if (event->event_id == HTTP_EVENT_ON_DATA && event->data_len > 0 &&
            voice.received + (size_t)event->data_len < sizeof(voice.response)) {
        memcpy(voice.response + voice.received, event->data, event->data_len);
        voice.received += event->data_len;
        voice.response[voice.received] = 0;
    }
    return ESP_OK;
}
static bool session_start(void)
{
    char url[384];
    snprintf(url, sizeof(url), "%s/api/demencare/device/voice", voice.base);
    esp_http_client_config_t config = {.url = url, .method = HTTP_METHOD_POST, .timeout_ms = 12000,
                                       .crt_bundle_attach = esp_crt_bundle_attach, .event_handler = http_event
                                      };
    esp_http_client_handle_t client = esp_http_client_init(&config);
    if (!client) {
        return false;
    }
    voice.received = 0; voice.response[0] = 0;
    esp_http_client_set_header(client, "Content-Type", "application/json");
    const char *body = "{\"action\":\"start\"}";
    esp_http_client_set_post_field(client, body, (int)strlen(body));
    esp_err_t result = esp_http_client_perform(client);
    int status = esp_http_client_get_status_code(client);
    esp_http_client_cleanup(client);
    if (result != ESP_OK || status != 200) {
        atomic_store(&voice.error, status);
        return false;
    }
    cJSON *json = cJSON_Parse(voice.response);
    const cJSON *app = cJSON_GetObjectItemCaseSensitive(json, "appId");
    const cJSON *channel = cJSON_GetObjectItemCaseSensitive(json, "channel");
    const cJSON *token = cJSON_GetObjectItemCaseSensitive(json, "token");
    bool valid = cJSON_IsString(app) && cJSON_IsString(channel) && cJSON_IsString(token) &&
                 strlen(app->valuestring) < sizeof(voice.app_id) && strlen(channel->valuestring) < sizeof(voice.channel) &&
                 strlen(token->valuestring) < sizeof(voice.token);
    if (valid) {
        strcpy(voice.app_id, app->valuestring);
        strcpy(voice.channel, channel->valuestring);
        strcpy(voice.token, token->valuestring);
    }
    cJSON_Delete(json);
    return valid;
}

static void voice_task(void *ctx)
{
    (void)ctx;
    atomic_store(&voice.stage, 1);
    wifi_ap_record_t ap;
    while (esp_wifi_sta_get_ap_info(&ap) != ESP_OK || !session_start()) {
        vTaskDelay(pdMS_TO_TICKS(2000));
    }
    atomic_store(&voice.stage, 2);
    aosl_ctor();
    agora_rtc_event_handler_t handlers = {.on_join_channel_success = joined, .on_rejoin_channel_success = joined,
                                          .on_connection_lost = lost, .on_audio_data = audio, .on_error = rtc_error
                                         };
    rtc_service_option_t service = {.area_code = AREA_CODE_GLOB};
    service.log_cfg.log_disable = true;
    int error = agora_rtc_init(voice.app_id, &handlers, &service);
    if (!error) {
        error = agora_rtc_create_connection(&voice.connection);
    }
    rtc_channel_options_t options = {.auto_subscribe_audio = true, .enable_audio_jitter_buffer = true, .enable_audio_decode = true,
                                     .audio_codec_opt = {.audio_codec_type = AUDIO_CODEC_TYPE_G722, .pcm_sample_rate = 16000, .pcm_channel_num = 1, .pcm_duration = 60}
                                    };
    if (!error) {
        error = agora_rtc_join_channel(voice.connection, voice.channel, 7001, voice.token, &options);
    }
    atomic_store(&voice.error, error);
    atomic_store(&voice.stage, error ? 5 : 3);
    if (error) {
        ESP_LOGE(TAG, "RTC start failed %d; UI remains active", error);
        vTaskDeleteWithCaps(NULL);
        return;
    }
    esp_err_t codec_result = audio_start();
    if (codec_result != ESP_OK) {
        atomic_store(&voice.error, codec_result);
        atomic_store(&voice.stage, 5);
        vTaskDeleteWithCaps(NULL);
        return;
    }
    xTaskCreateWithCaps(speaker_task, "dc_speaker", 8192, NULL, 5, NULL, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    int16_t *stereo = heap_caps_malloc(SAMPLES * 4, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    int16_t *mono = heap_caps_malloc(SAMPLES * 2, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!stereo || !mono) {
        vTaskDeleteWithCaps(NULL);
        return;
    }
    while (true) {
        size_t bytes = 0;
        if (i2s_channel_read(voice.rx, stereo, SAMPLES * 4, &bytes, 150) != ESP_OK || bytes != SAMPLES * 4) {
            continue;
        }
        unsigned peak = 0;
        for (unsigned i = 0; i < SAMPLES; i++) {
            mono[i] = stereo[i * 2];
            unsigned value = (unsigned)abs(mono[i]);
            if (value > peak) {
                peak = value;
            }
        }
        atomic_store(&voice.mic_peak, peak);
        if ((unsigned)(esp_timer_get_time() / 1000) - atomic_load(&voice.last_remote_ms) < 700U) {
            memset(mono, 0, SAMPLES * 2);
        }
        if (atomic_load(&voice.joined)) {
            audio_frame_info_t info = {.data_type = AUDIO_DATA_TYPE_PCM};
            if (agora_rtc_send_audio_data(voice.connection, mono, SAMPLES * 2, &info) == 0) {
                atomic_fetch_add(&voice.sent, 1);
            }
        }
    }
}

void app_voice_request(void)
{
    atomic_store(&voice.requested, true);
}
void app_voice_start(const char *base_url)
{
    snprintf(voice.base, sizeof(voice.base), "%s", base_url);
    voice.playback = xStreamBufferCreateWithCaps(32768, 1, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!voice.playback) {
        return;
    }
    ESP_ERROR_CHECK_WITHOUT_ABORT(esp_iris_rpc_register(0x4445, 1, diagnostic, NULL));
    xTaskCreateWithCaps(voice_task, "dc_voice", 16384, NULL, 4, NULL, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
}
