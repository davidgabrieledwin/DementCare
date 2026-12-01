idf_component_register(SRCS "app_camera.c" INCLUDE_DIRS "include"
    REQUIRES app_device mosaico_module_camera quirc cjson esp_timer esp_iris esp_system)
