import { press, text } from '../shared.mjs';
// PLACEHOLDER: only the pins are right. The drawing comes from the branch "board-drawings".
// The Arduino Uno R3 with the ATmega328P. Pins: https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf
const width = 560, height = 390, word = { class: 'part-text light small' };
export default {
  name: 'Arduino Uno R3', inShort: 'The classic of Arduino. 5 V, no Wi-Fi.', maker: 'Arduino', chip: 'atmega328p', arduino: 'uno', macro: 'AVR_UNO',
  sockets: [{ side: 'top', x: 62, y: 12, pins: 'SCL=19 SDA=18 AREF GND.1 13=13 12=12 11=11 10=10 9=9 8=8 7=7 6=6 5=5 4=4 3=3 2=2 1=1 0=0' },
    { side: 'bottom', x: 170, y: height - 12, pins: 'NC IOREF RST 3V3 5V GND.2 GND.3 VIN A0=14 A1=15 A2=16 A3=17 A4=18 A5=19' }],
  names: 'A0=14 A1=15 A2=16 A3=17 A4=18 A5=19 SDA=18 SCL=19 SS=10 MOSI=11 MISO=12 SCK=13 LED_BUILTIN=13',
  uses: { AREF: 'for another voltage for analogRead', NC: 'it leads to nothing', 0: 'RX of Serial', 1: 'TX of Serial' },
  led: { gpio: 13, on: 1, transistor: true, volts: 2, ohms: 1000, colors: ['#5d5636', '#ffd94a'] }, boot: null, width, height, top: 12,
  draw: () => `<rect x="6" y="2" width="${width - 12}" height="${height - 4}" rx="10" fill="#1b5a70"/>
    ${press({ action: 'restart' }, 'Button RESET: restart the board', '<rect x="20" y="60" width="30" height="28" rx="3" fill="#d7dddd" stroke="#8d989c"/><circle cx="35" cy="74" r="8.5" fill="#f7f9f8" stroke="#8d989c"/>')}
    <circle cx="190" cy="90" r="18" class="glow" fill="#ffcf3a" data-id="glow"/><rect x="185" y="83" width="10" height="14" rx="2" fill="#5d5636" data-id="led"/>${text(214, 95, 'L', word)}
    <rect x="250" y="250" width="260" height="60" rx="3" fill="#0b0e10"/>${text(380, 285, 'ATmega328P', word)}${text(380, 190, 'Arduino Uno R3', { class: 'part-text light board-name' })}`,
  notes: ['Pin 0 and pin 1 belong to Serial. Leave them free when the sketch uses Serial.', 'The pins ~3, ~5, ~6, ~9, ~10 and ~11 can do analogWrite.']
};
