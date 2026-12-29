import { antenna, xiao } from './xiao.mjs';
// Pins: https://wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started/ ("Hardware overview"), compared with the ESP32 package 3.3.7.
export default {
  ...xiao({ word: 'ESP32C3', buttons: 'bottom', more: antenna(100, 252) }),
  name: 'XIAO ESP32C3', inShort: 'Very small. No light for the sketch, no touch pins.', chip: 'esp32c3', arduino: 'XIAO_ESP32C3', usb: true, flash: 4, psram: 0,
  left: 'D0=2 D1=3 D2=4 D3=5 D4=6 D5=7 D6=21', right: '5V GND 3V3 D10=10 D9=9 D8=8 D7=20',
  names: 'TX=21 RX=20 SDA=6 SCL=7 SS=20 MOSI=10 MISO=9 SCK=8 A0=2 A1=3 A2=4 D0=2 D1=3 D2=4 D3=5 D4=6 D5=7 D6=21 D7=20 D8=8 D9=9 D10=10',
  led: null, boot: 9,
  notes: ['D9 is also the button B. Do not connect it with GND while the board starts, or it waits for a new program.', 'Many pictures call D3 an analog pin. That does not work reliably, so take D0, D1 or D2.']
};
