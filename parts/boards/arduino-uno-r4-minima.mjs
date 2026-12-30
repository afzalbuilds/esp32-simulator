import { text } from '../shared.mjs';
import { header, lamp, lightL, uno } from './uno.mjs';
// The Arduino Uno R4 Minima with the RA4M1. Pins, the lights and the current of a pin:
//   https://docs.arduino.cc/resources/pinouts/ABX00080-full-pinout.pdf
//   https://docs.arduino.cc/resources/datasheets/ABX00080-datasheet.pdf
//   https://docs.arduino.cc/resources/schematics/ABX00080-schematics.pdf
// Names: variants/MINIMA of the package arduino:renesas_uno, https://github.com/arduino/ArduinoCore-renesas/tree/main/variants
// The lights L, TX and RX hang on pins of the chip. TX is pin 21 and RX is pin 22: they have no socket, and they are on at LOW.
const legs = Array.from({ length: 10 }, (_, i) => `<path d="M${431 + i * 9} 180v-9M${431 + i * 9} 284v9M419 ${192 + i * 9}h-9M523 ${192 + i * 9}h9" stroke="#c3cacc" stroke-width="4"/>`).join('');
const body = `${lightL(296, 117)}${lamp(296, 174, 'TX', 'tx')}${lamp(296, 200, 'RX', 'rx')}
  ${legs}<rect x="419" y="180" width="104" height="104" rx="4" fill="#15191c"/>${text(471, 229, 'RA4M1', { class: 'part-text light strong' })}${text(471, 255, 'simulated', { class: 'part-text light small' })}
  ${header(636, 106, 2, 4)}${text(610, 134, 'SWD', { class: 'part-text light small' })}
  <rect x="612" y="168" width="14" height="10" rx="2" fill="#6fe08a"/>${text(588, 178, 'ON', { class: 'part-text light small' })}
  ${text(548, 370, 'UNO R4', { class: 'part-text light board-name' })}${text(548, 398, 'Minima', { class: 'part-text light strong' })}
  <rect x="42" y="262" width="46" height="52" rx="3" fill="#0b0e10"/><rect x="106" y="270" width="34" height="34" rx="3" fill="#c3cacc"/><rect x="48" y="340" width="20" height="36" rx="3" fill="#0b0e10"/><rect x="82" y="340" width="20" height="36" rx="3" fill="#0b0e10"/>`;

export default {
  ...uno({ color: '#1a5490', first: 'BOOT', usb: 'c', digital: 530, body }),
  name: 'Arduino Uno R4 Minima', inShort: 'The newer Uno, much faster. HIGH is 5 V.', from: 'https://docs.arduino.cc/hardware/uno-r4-minima/', chip: 'ra4m1', arduino: 'minima', usb: true, flash: 0.25, psram: 0, better: { RX: 0, TX: 1 },
  hidden: { LED_TX: { gpio: 21, x: 303, y: 179 }, LED_RX: { gpio: 22, x: 303, y: 205 } },
  names: `SS=10 CS=10 MOSI=11 MISO=12 SCK=13 SDA=18 SCL=19 DAC=14 LED_BUILTIN=13 LED_TX=21 LED_RX=22 A0=14 A1=15 A2=16 A3=17 A4=18 A5=19 ${Array.from({ length: 16 }, (_, i) => `D${i}=${i}`).join(' ')}`,
  uses: {
    21: 'the light TX', 22: 'the light RX',
    AREF: 'the reference voltage for analogRead()', IOREF: 'gives 5 V, so that a shield knows the voltage of the board', RST: 'connected with GND, it restarts the board', BOOT: 'for the boot mode of the chip: connect nothing there'
  },
  led: { gpio: 13, on: 1, volts: 2, ohms: 330, colors: ['#5d5636', '#ffd94a'] }, boot: null,
  notes: [
    'HIGH is 5 V. A part that works with 3.3 V only can break at these pins.',
    'A pin can give 8 mA at most. That is less than on the Uno R3: put a large resistor in front of every LED.',
    'Serial goes to the USB socket. Serial1 is the serial port at the pins 0 (RX) and 1 (TX).',
    'The board has no Wi-Fi. The Uno R4 WiFi has it.'
  ]
};
