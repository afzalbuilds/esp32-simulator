import { espressif } from './espressif.mjs';
// Espressif's own board for the ESP32-C3. Pins: https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32c3/esp32-c3-devkitm-1/user_guide.html
export default {
  ...espressif({ name: 'C3 DevKitM-1', pins: 15, reset: ['RST', 'right'], rgb: ['right', 8] }),
  name: 'ESP32-C3-DevKitM-1', inShort: 'A light for every color at GPIO 8. No touch pins.', chip: 'esp32c3', arduino: 'esp32c3', macro: 'ESP32C3_DEV', flash: 4, psram: 0,
  left: 'GND.1 3V3.1 3V3.2 2 3 GND.2 RST GND.3 0 1 10 GND.4 5V.1 5V.2 GND.5', right: 'GND.6 TX=21 RX=20 GND.7 9 8 GND.8 7 6 5 4 GND.9 18 19 GND.10',
  names: 'TX=21 RX=20 SDA=8 SCL=9 SS=7 MOSI=6 MISO=5 SCK=4 A0=0 A1=1 A2=2 A3=3 A4=4 A5=5',
  led: null, rgb: { gpio: 8 }, boot: 9,
  notes: ['SDA is also the pin of the RGB light, and SCL is also the button BOOT. For I2C, two other pins are better: Wire.begin(6, 7).']
};
