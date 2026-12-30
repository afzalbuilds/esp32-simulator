import { pico } from './pico.mjs';
// The Raspberry Pi Pico 2, with the RP2350A and 4 MB flash.
// Pins and the light (GPIO 25): https://datasheets.raspberrypi.com/pico/pico-2-datasheet.pdf, chapter 2.
// Names: variants/rpipico2 of the package rp2040:rp2040, https://github.com/earlephilhower/arduino-pico/tree/master/variants
export default {
  ...pico({ word: '2', chip: 'RP2350', color: '#1d6354' }),
  name: 'Raspberry Pi Pico 2', inShort: 'The newer Pico, faster and with more memory. No Wi-Fi.', from: 'https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html', chip: 'rp2350', arduino: 'rpipico2', flash: 4,
  notes: [
    'HIGH is 3.3 V. Connect no more than that to a pin.',
    'Only GP26, GP27 and GP28 can read analog values. In a sketch they are A0, A1 and A2.',
    'Serial is the USB socket. Serial1 is at GP0 (TX) and GP1 (RX).',
    'The pin 3V3(OUT) gives power for parts: take less than 300 mA there.',
    'There is no reset button. A wire from RUN to GND restarts the chip.'
  ]
};
