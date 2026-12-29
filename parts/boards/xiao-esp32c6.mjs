import { antenna, xiao } from './xiao.mjs';
// Pins: https://wiki.seeedstudio.com/xiao_esp32c6_getting_started/ ("Hardware overview"), compared with the ESP32 package 3.3.7. The LED and its
// resistor of 1.5 kΩ are in the circuit diagram of the maker.
export default {
  ...xiao({ word: 'ESP32C6', buttons: 'top', led: '#ffd23e', more: `<rect x="70" y="222" width="60" height="18" rx="3" fill="#e9eef0"/>${antenna(34, 258)}` }),
  name: 'XIAO ESP32C6', inShort: 'Very small. No touch pins.', chip: 'esp32c6', arduino: 'XIAO_ESP32C6', usb: true, flash: 4, psram: 0, schemes: 'default default_ffat no_ota huge_app',
  left: 'D0=0 D1=1 D2=2 D3=21 D4=22 D5=23 D6=16', right: '5V GND 3V3 D10=18 D9=20 D8=19 D7=17',
  hidden: { LED: { gpio: 15, x: 112, y: 64 }, BOOT: { gpio: 9, x: 166, y: 32 } }, inside: '3 14',
  names: 'TX=16 RX=17 SDA=22 SCL=23 SS=21 MOSI=18 MISO=20 SCK=19 A0=0 A1=1 A2=2 D0=0 D1=1 D2=2 D3=21 D4=22 D5=23 D6=16 D7=17 D8=19 D9=20 D10=18 WIFI_ENABLE=3 WIFI_ANT_CONFIG=14',
  led: { gpio: 15, on: 0, volts: 2, ohms: 1500, colors: ['#4a4f52', '#ffe27a'] }, boot: 9,
  notes: ['WIFI_ENABLE and WIFI_ANT_CONFIG choose the antenna. The simulator has no antenna, so they change nothing here.']
};
