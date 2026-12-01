idf_component_register(SRCS "app_voice.c" INCLUDE_DIRS "include"
    REQUIRES agora_rtc aosl esp-mosaico-bsp esp_codec_dev esp_driver_i2s
        esp_wifi esp_http_client esp_iris esp_timer mbedtls cjson)
