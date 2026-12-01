idf_component_register(SRCS "main.c"
    PRIV_REQUIRES app_voice app_camera app_device app_config app_display app_hello esp_iris esp_mosaico_app_recovery
        esp_mosaico_gsp_bundle mbedtls nvs_flash log)
