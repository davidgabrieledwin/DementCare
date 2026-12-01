cmake_minimum_required(VERSION 3.16)
set(MOSAICO_UTILS_ROOT "${CMAKE_CURRENT_LIST_DIR}/../../submodule/esp-mosaico-utils")
set(MOSAICO_BSP_ROOT "${CMAKE_CURRENT_LIST_DIR}/../../submodule/esp-mosaico-bsp")
if(NOT SDKCONFIG)
    set(SDKCONFIG "${CMAKE_BINARY_DIR}/sdkconfig")
endif()
if(NOT SDKCONFIG_DEFAULTS)
    set(SDKCONFIG_DEFAULTS "sdkconfig.defaults;sdkconfig.application.defaults")
endif()
include("${MOSAICO_UTILS_ROOT}/mosaico-tools/cmake/gsp_compiler.cmake")
list(APPEND EXTRA_COMPONENT_DIRS
    "${CMAKE_CURRENT_LIST_DIR}/../../.tools/references/mybot-esp32s31/components/mybot_stack/aosl"
    "${CMAKE_CURRENT_LIST_DIR}/../../.tools/references/mybot-esp32s31/components/mybot_stack/agora_rtc"
    "${MOSAICO_UTILS_ROOT}/mosaico-tools/components/esp_mosaico_app_recovery"
    "${MOSAICO_UTILS_ROOT}/mosaico-tools/components/esp_mosaico_gsp_bundle")
include("${MOSAICO_UTILS_ROOT}/mosaico-tools/cmake/mosaico_idf_project.cmake")
project(demencare VERSION 1.0.0)
idf_component_get_property(demencare_aosl_lib aosl COMPONENT_LIB)
# Upstream deliberately truncates diagnostic thread names to 15 characters.
target_compile_options(${demencare_aosl_lib} PRIVATE -Wno-error=format-truncation)
if(CMAKE_HOST_WIN32)
    # Preserve the short tool path for deeply nested multilib C++ headers.
    idf_build_set_property(COMPILE_OPTIONS "-no-canonical-prefixes" APPEND)
endif()
include("${MOSAICO_UTILS_ROOT}/mosaico-tools/cmake/system_update.cmake")
