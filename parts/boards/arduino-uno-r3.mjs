import { text } from '../shared.mjs';
import { header, lamp, lightL, uno } from './uno.mjs';
// The Arduino Uno R3 with the ATmega328P. Pins, their order and the current of a pin:
//   https://docs.arduino.cc/resources/pinouts/A000066-full-pinout.pdf
//   https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf
//   https://docs.arduino.cc/resources/schematics/A000066-schematics.pdf
// Names: the variant "standard" of the package arduino:avr 1.8.7. A sketch writes the number at the pin: 13 is pin 13, and A0 is 14.
// The light L does not take its current from pin 13: an amplifier reads the pin and feeds the light.
// The lights TX and RX belong to the second chip, which is between USB and the serial port, so a sketch cannot switch them.
const middle = 495, legs = y => Array.from({ length: 14 }, (_, i) => `<rect x="${316 + i * 26}" y="${y}" width="10" height="12" fill="#c3cacc"/>`).join('');
const body = `${lightL(290, 119)}${lamp(290, 178, 'TX', 'tx')}${lamp(290, 204, 'RX', 'rx')}
  <rect x="612" y="171" width="14" height="10" rx="2" fill="#6fe08a"/>${text(646, 181, 'ON', { class: 'part-text light small' })}
  ${header(154, 114, 3, 2)}<rect x="188" y="180" width="44" height="44" rx="3" fill="#0b0e10"/>
  <rect x="148" y="278" width="78" height="32" rx="16" fill="#c3cacc"/><rect x="44" y="352" width="58" height="50" rx="3" fill="#0b0e10"/><rect x="54" y="344" width="38" height="10" fill="#c3cacc"/>
  <circle cx="200" cy="466" r="31" fill="#d7dddd" stroke="#8d989c" stroke-width="3"/><circle cx="268" cy="466" r="31" fill="#d7dddd" stroke="#8d989c" stroke-width="3"/>
  ${text(430, 262, 'UNO R3', { class: 'part-text light board-name' })}
  ${legs(334)}${legs(424)}<rect x="308" y="344" width="374" height="82" rx="5" fill="#15191c"/><path d="M308 372a13 13 0 0 1 0 26Z" fill="#4a5358"/>
  ${text(middle, 381, 'ATmega328P', { class: 'part-text light strong' })}${text(middle, 406, 'simulated', { class: 'part-text light small' })}`;

export default {
  ...uno({ color: '#14697a', first: 'NC', usb: 'b', digital: 430, body }),
  name: 'Arduino Uno R3', inShort: 'The classic Arduino. HIGH is 5 V.', from: 'https://docs.arduino.cc/hardware/uno-rev3/', chip: 'atmega328p', arduino: 'uno', flash: 32 / 1024, psram: 0,
  names: 'SS=10 MOSI=11 MISO=12 SCK=13 SDA=18 SCL=19 LED_BUILTIN=13 A0=14 A1=15 A2=16 A3=17 A4=18 A5=19',
  uses: {
    0: 'RX of the serial port to the computer', 1: 'TX of the serial port to the computer',
    AREF: 'the reference voltage for analogRead()', IOREF: 'gives 5 V, so that a shield knows the voltage of the board', RST: 'connected with GND, it restarts the board'
  },
  led: { gpio: 13, on: 1, transistor: true, volts: 2, ohms: 1000, full: 1.3, colors: ['#5d5636', '#ffd94a'] }, boot: null,
  notes: [
    'HIGH is 5 V. A part that works with 3.3 V only can break at these pins.',
    'Pins 0 and 1 belong to Serial: connect nothing there while you use the Serial Monitor.',
    'Only the pins with ~ (3, 5, 6, 9, 10 and 11) can do analogWrite().',
    'SDA and SCL next to AREF are the same two pins as A4 and A5.',
    'A pin can give 20 mA at most, and 3.3V gives only 50 mA. For VIN or the round socket, take 7 to 12 V.'
  ]
};
