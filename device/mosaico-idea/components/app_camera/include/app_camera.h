// SPDX-License-Identifier: Apache-2.0
#pragma once
#include "app_device.h"
/* Starts an independent QR task. Init/capture failures never stop the UI.
 * Camera frames are transient, local only, and are never stored or transmitted. */
void app_camera_start(app_device_handle_t device, app_hello_handle_t controller);
