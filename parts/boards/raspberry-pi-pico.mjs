import { pico } from './pico.mjs';
// The first Raspberry Pi Pico, with the RP2040 and 2 MB flash.
// Pins and the light (GPIO 25): https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf, chapter 2.
// Names: variants/rpipico of the package rp2040:rp2040, https://github.com/earlephilhower/arduino-pico/tree/master/variants
export default {
  ...pico({ chip: 'RP2040', color: '#1f6b4a' }),
  name: 'Raspberry Pi Pico', inShort: 'Small and cheap, two cores, no Wi-Fi.', from: 'https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html', chip: 'rp2040', arduino: 'rpipico', flash: 2,
  notes: [
    'HIGH is 3.3 V. A pin can break when it gets 5 V.',
    'Only GP26, GP27 and GP28 can read analog values. In a sketch they are A0, A1 and A2.',
    'Serial is the USB socket. Serial1 is at GP0 (TX) and GP1 (RX).',
    'The pin 3V3(OUT) gives power for parts: take less than 300 mA there.',
    'There is no reset button. A wire from RUN to GND restarts the chip.'
  ]
};
