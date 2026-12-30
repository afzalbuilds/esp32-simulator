import { press, text } from '../shared.mjs';
// The ESP32-S3 in the shape of an Arduino Nano (45 x 18 mm). Pins: chapters 4 and 5 of the datasheet ABX00083 and its circuit diagram,
// https://docs.arduino.cc/hardware/nano-esp32/, compared with the ESP32 package 3.3.7.
// Here a sketch writes the number of the pin on the board and not the GPIO: 5 is D5, and that is GPIO 8. See "numbers" in index.mjs.
// The yellow light hangs on a transistor, so it takes no current from D13. The other light is three in one, between 3.3 V and three pins: each color is on at LOW.
// Drawn by us, in the look of this simulator.
const width = 212, height = 494, middle = width / 2, word = { class: 'part-text light small' };
const hole = (x, y) => `<circle cx="${x}" cy="${y}" r="7" fill="#c8a951"/><circle cx="${x}" cy="${y}" r="4" fill="#0f2f3b"/>`;
export default {
  name: 'Arduino Nano ESP32', inShort: 'By Arduino. The sketch writes D5 or 5, not the GPIO.', maker: 'Arduino', chip: 'esp32s3', arduino: 'nano_nora', macro: 'NANO_ESP32', usb: true, tinyUsb: true, usbIs: ['Nano ESP32', 'Arduino', 0x2341, 0x0070], options: 'USBMode=hwcdc', flash: 16, psram: 8, psramOn: true, schemes: 'nano_fat nano_spiffs',
  left: 'D13=48 3V3 B0=46 A0=1 A1=2 A2=3 A3=4 A4=11 A5=12 A6=13 A7=14 VBUS B1=0 GND.1 VIN', right: 'D12=47 D11=38 D10=21 D9=18 D8=17 D7=10 D6=9 D5=8 D4=7 D3=6 D2=5 GND.2 RST D0=44 D1=43',
  prints: { D0: 'RX0', D1: 'TX1' }, hidden: { LED_BLUE: { gpio: 45, x: middle + 22, y: 104 } },
  numbers: '44 43 5 6 7 8 9 10 17 18 21 38 47 48 46 0 45 1 2 3 4 11 12 13 14',
  names: `D0=44 D1=43 D2=5 D3=6 D4=7 D5=8 D6=9 D7=10 D8=17 D9=18 D10=21 D11=38 D12=47 D13=48 A0=1 A1=2 A2=3 A3=4 A4=11 A5=12 A6=13 A7=14
    LED_RED=46 LED_GREEN=0 LED_BLUE=45 LEDR=46 LEDG=0 LEDB=45 TX=43 RX=44 RTS=45 CTS=6 DTR=1 DSR=7 SS=21 MOSI=38 MISO=47 SCK=48 SDA=11 SCL=12
    PIN_I2S_SCK=10 PIN_I2S_FS=17 PIN_I2S_SD=18 PIN_I2S_SD_OUT=18 PIN_I2S_SD_IN=21 LED_BUILTIN=48`,   // LED_BUILTIN is only a name here. On the other boards, it is also a macro: #ifdef finds it
  led: { gpio: 48, on: 1, transistor: true, volts: 2.1, ohms: 499, colors: ['#5d5636', '#ffd94a'] }, trio: { red: 46, green: 0, blue: 45, volts: [1.8, 2.6, 2.7], ohms: 499 }, boot: null,
  width, height, top: 66,
  draw: () => `<rect x="6" y="12" width="${width - 12}" height="${height - 14}" rx="4" fill="#1b5a70"/>${hole(20, 27)}${hole(width - 20, 27)}${hole(20, height - 18)}${hole(width - 20, height - 18)}
    <g transform="translate(${middle} 0)"><rect x="-36" y="0" width="72" height="62" rx="6" fill="#c3cacc"/><rect x="-36" y="0" width="72" height="8" rx="4" fill="#9aa5a9"/><path d="M-22 30h44" stroke="#9aa5a9" stroke-width="3" stroke-linecap="round"/>
    <circle cx="-56" cy="25" r="18" class="glow" fill="#ffcf3a" data-id="glow"/><rect x="-61" y="18" width="10" height="14" rx="2" fill="#5d5636" data-id="led"/>${text(-56, 47, 'LED', word)}
    <rect x="48" y="18" width="10" height="14" rx="2" fill="#6fe08a"/>
    ${press({ action: 'restart' }, 'Button RST: restart the board', '<rect x="-36" y="90" width="30" height="28" rx="3" fill="#d7dddd" stroke="#8d989c"/><circle cx="-21" cy="104" r="8.5" fill="#f7f9f8" stroke="#8d989c"/>')}${text(-21, 136, 'RST', word)}
    <circle cx="22" cy="104" r="22" class="glow" data-id="rgb-glow"/><rect x="13" y="95" width="18" height="18" rx="3" fill="#e8ebe8"/><circle cx="22" cy="104" r="6.5" fill="#c9cfcc" data-id="rgb"/>${text(22, 136, 'RGB', word)}
    <rect x="-4" y="154" width="40" height="40" rx="2" fill="#0b0e10"/><circle cx="3" cy="187" r="2.5" fill="#4a5358"/><rect x="-32" y="160" width="16" height="16" rx="1" fill="#0b0e10"/><rect x="-30" y="266" width="30" height="14" rx="3" fill="#c3cacc"/>
    ${text(0, 224, 'Nano', { class: 'part-text light board-name' })}${text(0, 246, 'ESP32', { class: 'part-text light small strong' })}
    <rect x="-37" y="310" width="74" height="${height - 312}" fill="#6d9440"/><rect x="-37" y="310" width="74" height="118" rx="3" fill="#c3cacc"/><rect x="-34" y="313" width="68" height="112" rx="3" fill="#d7dddd"/>${text(0, 360, 'ESP32-S3', { class: 'part-text small strong' })}${text(0, 388, 'simulated', { class: 'part-text small' })}</g>`,
  notes: ['Serial0 is the serial port at the pins RX0 and TX1.', 'LED_RED, LED_GREEN and LED_BLUE are three lights in one. Each one is on at LOW. B0 and B1 belong to red and green: connect nothing there.',
    'It has no BOOT button. VBUS gives the 5 V of the USB cable. VIN is for a power supply of 6 to 21 V.']
};
