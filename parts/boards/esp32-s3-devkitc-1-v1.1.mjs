import { espressif } from './espressif.mjs';
import first from './esp32-s3-devkitc-1.mjs';
// Version 1.1 of the same board. Only the RGB light has another pin: https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.1.html
export default {
  ...first, ...espressif({ name: 'S3 v1.1', pins: 22, high: 190, reset: ['RST', 'right'], sockets: ['UART', 'USB'], rgb: ['left', 38] }),
  name: 'ESP32-S3-DevKitC-1 v1.1', inShort: '"RGB@IO38" is printed on it: the light is at GPIO 38.', rgb: { gpio: 38, builtin: 48 },
  notes: ['This is the version with "RGB@IO38" printed on it. For the Arduino IDE, RGB_BUILTIN is always GPIO 48, so this name does not reach the light here.', ...first.notes]
};
