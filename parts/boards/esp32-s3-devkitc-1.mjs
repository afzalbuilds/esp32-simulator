import { espressif } from './espressif.mjs';
// Espressif's own board for the ESP32-S3, as it is sold most: with the module N16R8 (16 MB flash, 8 MB PSRAM). Many cheap boards with two USB sockets are copies of it.
// Pins: https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.0.html
export default {
  ...espressif({ name: 'S3 DevKitC-1', pins: 22, high: 190, reset: ['RST', 'right'], sockets: ['UART', 'USB'], rgb: ['left', 48] }),
  name: 'ESP32-S3-DevKitC-1', inShort: 'Many pins, and a light for every color at GPIO 48.', chip: 'esp32s3', arduino: 'esp32s3', macro: 'ESP32S3_DEV', flash: 16, psram: 8, schemes: 'default default_ffat min_spiffs no_ota app3M_fat9M_16MB huge_app',
  left: '3V3.1 3V3.2 RST 4 5 6 7 15 16 17 18 8 3 46 9 10 11 12 13 14 5V GND.1', right: 'GND.2 TX=43 RX=44 1 2 42 41 40 39 38 37 36 35 0 45 48 47 21 20 19 GND.3 GND.4', prints: { GND: 'G' },
  names: `TX=43 RX=44 SDA=8 SCL=9 SS=10 MOSI=11 MISO=13 SCK=12 A0=1 A1=2 A2=3 A3=4 A4=5 A5=6 A6=7 A7=8 A8=9 A9=10 A10=11 A11=12 A12=13 A13=14 A14=15 A15=16 A16=17 A17=18 A18=19 A19=20
    T1=1 T2=2 T3=3 T4=4 T5=5 T6=6 T7=7 T8=8 T9=9 T10=10 T11=11 T12=12 T13=13 T14=14`,
  led: null, rgb: { gpio: 48 }, boot: 0, memory: '35-37',
  notes: ['Serial is the socket UART. The socket USB belongs to the chip itself and is not simulated.', 'GPIO 35, 36 and 37 belong to the PSRAM. Do not use them.']
};
