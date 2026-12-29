import { espressif } from './espressif.mjs';
// Espressif's own board for the ESP32-C6. Pins: https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32c6/esp32-c6-devkitc-1/user_guide.html
export default {
  ...espressif({ name: 'C6 DevKitC-1', pins: 16, high: 160, reset: ['RST', 'left'], sockets: ['UART', 'USB'], rgb: ['left', 8] }),
  name: 'ESP32-C6-DevKitC-1', inShort: 'A light for every color at GPIO 8. No touch pins.', chip: 'esp32c6', arduino: 'esp32c6', macro: 'ESP32C6_DEV', flash: 8, psram: 0, schemes: 'default default_ffat min_spiffs no_ota huge_app 8MB',
  left: '3V3 RST 4 5 6 7 0 1 8 10 11 2 3 5V GND.1 NC.1', right: 'GND.2 TX=16 RX=17 15 23 22 21 20 19 18 9 GND.3 13 12 GND.4 NC.2', prints: { GND: 'G' },
  names: 'TX=16 RX=17 SDA=23 SCL=22 SS=18 MOSI=19 MISO=20 SCK=21 A0=0 A1=1 A2=2 A3=3 A4=4 A5=5 A6=6 SDA1=6 SCL1=7',
  led: null, rgb: { gpio: 8 }, boot: 9,
  notes: ['Serial is the socket UART. The socket USB belongs to the chip itself and is not simulated.', 'The two pins NC lead to nothing.']
};
