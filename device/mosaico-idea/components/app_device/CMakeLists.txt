idf_component_register(SRCS "app_device.c" INCLUDE_DIRS "include"
    REQUIRES app_hello app_config cjson esp_wifi esp_event esp_netif esp_http_client
        mbedtls nvs_flash esp_iris esp_timer)
