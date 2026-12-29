import devkit from './esp32-devkit-v1.mjs';
import { espressif } from './espressif.mjs';
// Espressif's own board for the first ESP32, with 38 pins. Many cheap boards with 38 pins are copies of it.
// Pins: https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html
export default {
  ...espressif({ name: 'DevKitC V4', pins: 19, high: 170, reset: ['EN', 'left'] }),
  name: 'ESP32-DevKitC V4', inShort: '38 pins. No light for the sketch.', chip: 'esp32', arduino: 'esp32', macro: 'ESP32_DEV', flash: 4, psram: 0,
  left: '3V3 EN VP=36 VN=39 34 35 32 33 25 26 27 14 12 GND.1 13 D2=9 D3=10 CMD=11 5V', right: 'GND.2 23 22 TX=1 RX=3 21 GND.3 19 18 5 17 16 4 0 2 15 D1=8 D0=7 CLK=6',
  names: devkit.names, led: null, boot: 0,
  notes: ['D0, D1, D2, D3, CMD and CLK are GPIO 6 to 11. They belong to the flash memory. Do not use them.', 'On a real board with the module ESP32-WROVER, GPIO 16 and 17 are not free either.']
};
