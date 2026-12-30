import { antenna, xiao } from './xiao.mjs';
// Pins: https://wiki.seeedstudio.com/xiao_esp32s3_getting_started/ ("Hardware overview"), compared with the ESP32 package 3.3.7.
// The resistor of the LED is not in these pages: 1.5 kΩ is what the XIAO ESP32C6 has.
const connector = '<rect x="64" y="222" width="72" height="20" rx="2" fill="#0b0e10"/><path d="M70 228h60M70 236h60" stroke="#c8a951" stroke-width="3" stroke-dasharray="3 3"/>';
export const s3 = {
  maker: 'Seeed Studio', chip: 'esp32s3', arduino: 'XIAO_ESP32S3', usb: true, usbIs: ['XIAO_ESP32S3', 'Espressif Systems', 0x2886, 0x0056], flash: 8, psram: 8, schemes: 'default_8MB max_app_8MB',
  left: 'D0=1 D1=2 D2=3 D3=4 D4=5 D5=6 D6=43', right: '5V GND 3V3 D10=9 D9=8 D8=7 D7=44',
  hidden: { LED: { gpio: 21, x: 112, y: 64 }, BOOT: { gpio: 0, x: 166, y: 32 } },
  names: `TX=43 RX=44 SDA=5 SCL=6 SS=44 MOSI=9 MISO=8 SCK=7 A0=1 A1=2 A2=3 A3=4 A4=5 A5=6 A8=7 A9=8 A10=9 D0=1 D1=2 D2=3 D3=4 D4=5 D5=6 D6=43 D7=44 D8=7 D9=8 D10=9
    T1=1 T2=2 T3=3 T4=4 T5=5 T6=6 T7=7 T8=8 T9=9`,
  led: { gpio: 21, on: 0, volts: 2, ohms: 1500, colors: ['#4a4f52', '#ffb35c'] }, boot: 0
};
export default { ...xiao({ word: 'ESP32S3', buttons: 'top', led: '#ff9a2e', more: connector + antenna(34, 258) }), ...s3, name: 'XIAO ESP32S3', inShort: 'Very small, with touch pins.' };
