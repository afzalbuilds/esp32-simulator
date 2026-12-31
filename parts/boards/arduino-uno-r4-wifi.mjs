import { text } from '../shared.mjs';
import { header, lamp, lightL, strip, uno } from './uno.mjs';
// The Arduino Uno R4 WiFi with the RA4M1. An ESP32-S3 on the board does Wi-Fi and Bluetooth, and it is between USB and the RA4M1.
// Pins, the LED matrix and the lights:
//   https://docs.arduino.cc/resources/pinouts/ABX00087-full-pinout.pdf
//   https://docs.arduino.cc/resources/datasheets/ABX00087-datasheet.pdf
//   https://docs.arduino.cc/resources/schematics/ABX00087-schematics.pdf (page 2: the lights of the matrix, 1 to 96, row by row)
// Names: variants/UNOWIFIR4 of the package arduino:renesas_uno, https://github.com/arduino/ArduinoCore-renesas/tree/main/variants
// The lights of the matrix have data-id "m0" (top left) to "m95" (bottom right), 12 in a row, so that the simulator can switch them.
// The light L hangs on a transistor. The lights TX and RX are for the serial port, so a sketch does not switch them as lights.
const matrix = Array.from({ length: 96 }, (_, i) => `<rect x="${367 + (i % 12) * 22}" y="${281 + Math.floor(i / 12) * 21}" width="10" height="10" rx="2" fill="#5c3a36" data-id="m${i}"/>`).join('');
const legs = Array.from({ length: 10 }, (_, i) => `<path d="M${515 + i * 9} 143v-9M${515 + i * 9} 247v9M503 ${155 + i * 9}h-9M607 ${155 + i * 9}h9" stroke="#c3cacc" stroke-width="4"/>`).join('');
const body = `<rect x="14" y="262" width="208" height="154" rx="4" fill="#0b0e10"/><path d="M26 274v130h26M26 300h26M26 326h26M26 352h26M26 378h26" stroke="#4a5358" stroke-width="4" fill="none"/>
  <rect x="78" y="266" width="140" height="146" rx="4" fill="#c3cacc"/><rect x="82" y="270" width="132" height="138" rx="3" fill="#d7dddd"/>${text(148, 334, 'ESP32-S3', { class: 'part-text small strong' })}${text(148, 358, 'Wi-Fi', { class: 'part-text small' })}
  ${header(178, 108, 3, 2)}${lightL(280, 117)}${lamp(280, 174, 'TX', 'tx')}${lamp(280, 200, 'RX', 'rx')}
  ${legs}<rect x="503" y="143" width="104" height="104" rx="4" fill="#15191c"/>${text(555, 192, 'RA4M1', { class: 'part-text light strong' })}${text(555, 218, 'simulated', { class: 'part-text light small' })}
  <rect x="672" y="140" width="10" height="14" rx="2" fill="#6fe08a"/>${text(677, 174, 'ON', { class: 'part-text light small' })}
  ${text(378, 222, 'UNO R4', { class: 'part-text light board-name' })}${text(378, 248, 'WiFi', { class: 'part-text light strong' })}
  ${matrix}
  <rect x="656" y="382" width="52" height="66" rx="4" fill="#eef1ee" stroke="#8d989c"/><path d="M664 394h20M664 408h20M664 422h20M664 436h20" stroke="#9aa5a9" stroke-width="4"/>${text(682, 374, 'Qwiic', { class: 'part-text light small' })}
  ${strip(189, 540, 3)}`;

export default {
  ...uno({ color: '#17456b', first: 'BOOT', usb: 'c', digital: 540, body, more: [{ side: 'bottom', x: 189, y: 540, pins: 'OFF GND.4 VRTC' }] }),
  name: 'Arduino Uno R4 WiFi', inShort: 'With Wi-Fi and a matrix of 96 red lights. HIGH is 5 V.', from: 'https://docs.arduino.cc/hardware/uno-r4-wifi/', chip: 'ra4m1', arduino: 'unor4wifi', usb: true, flash: 0.25, psram: 0, wireless: true, wifi: 'WiFiS3.h', interrupts: '0-3 6 8 11 12 15-19', matrix: { across: 12, down: 8 }, better: { RX: 0, TX: 1 },
  names: `SS=10 CS=10 MOSI=11 MISO=12 SCK=13 SDA=18 SCL=19 DAC=14 LED_BUILTIN=13 A0=14 A1=15 A2=16 A3=17 A4=18 A5=19 ${Array.from({ length: 16 }, (_, i) => `D${i}=${i}`).join(' ')}`,
  uses: {
    AREF: 'the reference voltage for analogRead()', IOREF: 'gives 5 V, so that a shield knows the voltage of the board', RST: 'connected with GND, it restarts the board',
    BOOT: 'for the boot mode of the chip: connect nothing there', OFF: 'controls the power supply of the board', VRTC: 'for a battery that keeps the clock of the chip running'
  },
  led: { gpio: 13, on: 1, transistor: true, volts: 2, ohms: 330, full: 3.9, colors: ['#5d5636', '#ffd94a'] }, boot: null,
  notes: [
    'HIGH is 5 V at the pins. The Qwiic socket works with 3.3 V only, and its library object is Wire1.',
    'A pin can give 8 mA at most. That is less than on the Uno R3: put a large resistor in front of every LED.',
    'The 12 x 8 matrix of red lights is on the board. The library Arduino_LED_Matrix switches it.',
    'Serial goes to the USB socket. Serial1 is the serial port at the pins 0 (RX) and 1 (TX).'
  ]
};
