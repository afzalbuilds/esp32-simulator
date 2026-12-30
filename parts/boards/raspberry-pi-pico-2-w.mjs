import { pico } from './pico.mjs';
// The Raspberry Pi Pico 2 W: the Pico 2 with a Wi-Fi and Bluetooth chip, the CYW43439. 4 MB flash: the schematic names the part
// W25Q32RV, https://datasheets.raspberrypi.com/picow/pico-2-w-schematic.pdf (the text of the datasheet names a part with 2 MB once).
// Pins and the light: https://datasheets.raspberrypi.com/picow/pico-2-w-datasheet.pdf, chapter 2.
// The light does NOT hang on a GPIO of the RP2350: it is at the pin WL_GPIO0 of the Wi-Fi chip. The package rp2040:rp2040 gives it
// the number 64 (LED_BUILTIN, variants/rpipico2w), so that digitalWrite(LED_BUILTIN, HIGH) works. So the chip of this board needs a pin 64.
export default {
  ...pico({ word: '2 W', chip: 'RP2350', color: '#1d6354', wifi: true }),
  name: 'Raspberry Pi Pico 2 W', inShort: 'The Pico 2 with Wi-Fi and Bluetooth.', from: 'https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html', chip: 'rp2350', arduino: 'rpipico2w', flash: 4,
  notes: [
    'HIGH is 3.3 V. Connect no more than that to a pin.',
    'The light hangs on the Wi-Fi chip and not on a GPIO: write LED_BUILTIN, not a number.',
    'Only GP26, GP27 and GP28 can read analog values. In a sketch they are A0, A1 and A2.',
    'Serial is the USB socket. Serial1 is at GP0 (TX) and GP1 (RX).',
    'There is no reset button. A wire from RUN to GND restarts the chip.'
  ]
};
