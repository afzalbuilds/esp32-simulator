import { press, text } from '../shared.mjs';
// The classic Arduino Nano with the ATmega328P (45 x 18 mm). Pins, their order and the lights:
//   https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf
//   https://docs.arduino.cc/resources/datasheets/A000005-datasheet.pdf
//   https://docs.arduino.cc/resources/schematics/A000005-schematics.pdf
// Names: the variant "eightanaloginputs" of the package arduino:avr 1.8.7. A sketch writes the number at the pin: D13 is 13, and A0 is 14.
// The lights TX and RX belong to the chip between USB and the serial port, so a sketch cannot switch them.
// Drawn by us, in the look of this simulator.
const width = 212, height = 494, middle = width / 2, small = { class: 'part-text light small' };
const hole = (x, y) => `<circle cx="${x}" cy="${y}" r="7" fill="#c8a951"/><circle cx="${x}" cy="${y}" r="4" fill="#e7ece6"/>`;
const lamp = (x, label, color, id) => `<rect x="${x - 5}" y="328" width="10" height="16" rx="2" fill="${color}"${id ? ` data-id="${id}"` : ''}/>${text(x, 361, label, small)}`;
const legs = [0, 1, 2, 3, 4, 5, 6, 7].map(i => `<path d="M${81 + i * 7} 157v-7M${81 + i * 7} 223v7M73 ${165 + i * 7}h-7M139 ${165 + i * 7}h7" stroke="#c3cacc" stroke-width="3"/>`).join('');
export default {
  name: 'Arduino Nano', inShort: 'The small classic Arduino. HIGH is 5 V.', maker: 'Arduino', from: 'https://docs.arduino.cc/hardware/nano/', chip: 'atmega328p', arduino: 'nano', flash: 32 / 1024, psram: 0,
  left: 'D13=13 3V3 AREF A0=14 A1=15 A2=16 A3=17 A4=18 A5=19 A6=20 A7=21 5V RST GND.1 VIN', right: 'D12=12 D11=11 D10=10 D9=9 D8=8 D7=7 D6=6 D5=5 D4=4 D3=3 D2=2 GND.2 RST.2 D0=0 D1=1',
  prints: { D0: 'RX0', D1: 'TX1', AREF: 'REF', '3V3': '3.3V' },
  names: 'SS=10 MOSI=11 MISO=12 SCK=13 SDA=18 SCL=19 LED_BUILTIN=13 A0=14 A1=15 A2=16 A3=17 A4=18 A5=19 A6=20 A7=21',
  uses: { 0: 'RX of the serial port to the computer', 1: 'TX of the serial port to the computer', AREF: 'the reference voltage for analogRead()', RST: 'connected with GND, it restarts the board' },
  led: { gpio: 13, on: 1, volts: 2, ohms: 1000, colors: ['#5d5636', '#ffd94a'] }, boot: null,
  width, height, top: 66,
  draw: () => `<rect x="6" y="12" width="${width - 12}" height="${height - 14}" rx="4" fill="#14697a"/>${hole(20, 27)}${hole(width - 20, 27)}${hole(20, height - 18)}${hole(width - 20, height - 18)}
    <rect x="66" y="0" width="80" height="96" rx="6" fill="#c3cacc"/><rect x="66" y="0" width="80" height="9" rx="4" fill="#9aa5a9"/><path d="M84 42h44M90 54h32" stroke="#9aa5a9" stroke-width="3" stroke-linecap="round"/>
    ${legs}<g transform="rotate(45 ${middle} 190)"><rect x="${middle - 28}" y="162" width="56" height="56" rx="2" fill="#15191c"/></g>
    <rect x="146" y="234" width="12" height="30" rx="5" fill="#c3cacc"/>${text(92, 256, 'Nano', { class: 'part-text light board-name' })}
    ${press({ action: 'restart' }, 'Button RESET: restart the board', `<rect x="${middle - 17}" y="272" width="34" height="28" rx="3" fill="#d7dddd" stroke="#8d989c"/><circle cx="${middle}" cy="286" r="9" fill="#f7f9f8" stroke="#8d989c"/>`)}${text(middle, 318, 'RESET', small)}
    <circle cx="62" cy="336" r="18" class="glow" fill="#ffcf3a" data-id="glow"/>${lamp(62, 'L', '#5d5636', 'led')}${lamp(85, 'ON', '#6fe08a')}${lamp(110, 'RX', '#5d3f3f', 'rx')}${lamp(133, 'TX', '#3f5d48', 'tx')}
    ${text(middle, 396, 'simulated', small)}
    <rect x="66" y="436" width="80" height="52" rx="3" fill="#0b0e10"/>${[0, 1, 2].map(i => `<rect x="${75 + i * 27}" y="445" width="8" height="8" fill="#c8a951"/><rect x="${75 + i * 27}" y="471" width="8" height="8" fill="#c8a951"/>`).join('')}`,
  notes: [
    'HIGH is 5 V. A part that works with 3.3 V only can break at these pins.',
    'Many cheap and older Nano boards need "ATmega328P (Old Bootloader)" in the Arduino IDE.',
    'A6 and A7 can only read analog values: pinMode() and digitalWrite() do not work there.',
    'D0 (RX0) and D1 (TX1) belong to Serial: connect nothing there while you use the Serial Monitor.',
    'Only D3, D5, D6, D9, D10 and D11 can do analogWrite().'
  ]
};
