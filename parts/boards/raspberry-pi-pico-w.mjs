import { pico } from './pico.mjs';
// The Raspberry Pi Pico W: the Pico with a Wi-Fi and Bluetooth chip, the CYW43439.
// Pins and the light: https://datasheets.raspberrypi.com/picow/pico-w-datasheet.pdf, chapter 2.
// The light does NOT hang on a GPIO of the RP2040: it is at the pin WL_GPIO0 of the Wi-Fi chip. The package rp2040:rp2040 gives it
// the number 64 (LED_BUILTIN, variants/rpipicow), so that digitalWrite(LED_BUILTIN, HIGH) works. So the chip of this board needs a pin 64.
export default {
  ...pico({ word: 'W', chip: 'RP2040', color: '#1f6b4a', wifi: true }),
  name: 'Raspberry Pi Pico W', inShort: 'The Pico with Wi-Fi and Bluetooth.', from: 'https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html', chip: 'rp2040', arduino: 'rpipicow', flash: 2,
  notes: [
    'HIGH is 3.3 V. A pin can break when it gets 5 V.',
    'The light hangs on the Wi-Fi chip and not on a GPIO: write LED_BUILTIN, not a number.',
    'Only GP26, GP27 and GP28 can read analog values. In a sketch they are A0, A1 and A2.',
    'Serial is the USB socket. Serial1 is at GP0 (TX) and GP1 (RX).',
    'There is no reset button. A wire from RUN to GND restarts the chip.'
  ]
};
