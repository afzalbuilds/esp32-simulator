import { press, text } from '../shared.mjs';
// PLACEHOLDER: only the pins are right. The drawing comes from the branch "board-drawings".
// The Arduino Nano with the ATmega328P. Pins: https://docs.arduino.cc/resources/datasheets/A000005-datasheet.pdf
const width = 212, height = 494, middle = width / 2, word = { class: 'part-text light small' };
export default {
  name: 'Arduino Nano', inShort: 'Small, with the same chip as the Uno R3. 5 V, no Wi-Fi.', maker: 'Arduino', chip: 'atmega328p', arduino: 'nano', macro: 'AVR_NANO',
  left: 'D13=13 3V3 AREF A0=14 A1=15 A2=16 A3=17 A4=18 A5=19 A6=20 A7=21 5V RST GND.1 VIN', right: 'D12=12 D11=11 D10=10 D9=9 D8=8 D7=7 D6=6 D5=5 D4=4 D3=3 D2=2 GND.2 RST.2 D0=0 D1=1',
  names: 'A0=14 A1=15 A2=16 A3=17 A4=18 A5=19 A6=20 A7=21 SDA=18 SCL=19 SS=10 MOSI=11 MISO=12 SCK=13 LED_BUILTIN=13',
  uses: { AREF: 'for another voltage for analogRead', 0: 'RX of Serial', 1: 'TX of Serial', 20: 'only analogRead', 21: 'only analogRead' },
  led: { gpio: 13, on: 1, volts: 2, ohms: 1000, colors: ['#5d5636', '#ffd94a'] }, boot: null, width, height, top: 66,
  draw: () => `<rect x="6" y="12" width="${width - 12}" height="${height - 14}" rx="4" fill="#1b5a70"/><g transform="translate(${middle} 0)"><rect x="-36" y="0" width="72" height="62" rx="6" fill="#c3cacc"/>
    <circle cx="-22" cy="104" r="18" class="glow" fill="#ffcf3a" data-id="glow"/><rect x="-27" y="97" width="10" height="14" rx="2" fill="#5d5636" data-id="led"/>${text(-22, 134, 'L', word)}
    ${press({ action: 'restart' }, 'Button RESET: restart the board', '<rect x="6" y="90" width="30" height="28" rx="3" fill="#d7dddd" stroke="#8d989c"/><circle cx="21" cy="104" r="8.5" fill="#f7f9f8" stroke="#8d989c"/>')}
    <rect x="-34" y="230" width="68" height="68" fill="#0b0e10"/>${text(0, 190, 'Nano', { class: 'part-text light board-name' })}</g>`,
  notes: ['D0 and D1 belong to Serial. Leave them free when the sketch uses Serial.', 'D3, D5, D6, D9, D10 and D11 can do analogWrite.', 'A6 and A7 can only do analogRead. They are no digital pins, and they have no pull-up resistor.']
};
