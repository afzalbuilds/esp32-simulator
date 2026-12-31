import { press, text } from '../shared.mjs';
import { picoSchemes } from './schemes.mjs';
// The Raspberry Pi Pico, Pico W, Pico 2 and Pico 2 W: 21 x 51 mm, the USB socket at the top, 20 pins on each side, in the same places on all four.
// Pins and lights: the datasheet of each board, https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf and its neighbors (see each file).
// Names: variants/rpipico... of the package rp2040:rp2040, https://github.com/earlephilhower/arduino-pico/tree/master/variants
// The number of a pin in a sketch is the number of the GP pin: GP15 is 15. The light has no pin at the edge.
// Drawn by us, in the look of this simulator.
const width = 230, height = 590, middle = width / 2, small = { class: 'part-text light small' };
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const gp = n => `GP${n}=${n}`;
const left = [gp(0), gp(1), 'GND.1', ...range(2, 5).map(gp), 'GND.2', ...range(6, 9).map(gp), 'GND.3', ...range(10, 13).map(gp), 'GND.4', gp(14), gp(15)].join(' ');
const right = ['VBUS', 'VSYS', 'GND.5', 'EN_3V3', '3V3', 'ADC_VREF', gp(28), 'GNDA', gp(27), gp(26), 'RUN', gp(22), 'GND.6', gp(21), gp(20), gp(19), gp(18), 'GND.7', gp(17), gp(16)].join(' ');
const names = light => `SS=17 MOSI=19 MISO=16 SCK=18 SDA=4 SCL=5 LED_BUILTIN=${light} A0=26 A1=27 A2=28 A3=29 ${range(0, 29).map(n => `D${n}=${n}`).join(' ')}`;
const hole = (x, y) => `<circle cx="${x}" cy="${y}" r="8" fill="#c8a951"/><circle cx="${x}" cy="${y}" r="5" fill="#e7ece6"/>`;
/** The three places for a debugger. */
const debug = y => `${[91, 115, 139].map(x => `<circle cx="${x}" cy="${y}" r="6" fill="#c8a951"/><circle cx="${x}" cy="${y}" r="2.5" fill="#1b2126"/>`).join('')}${text(middle, y - 12, 'DEBUG', small)}`;
/** The Wi-Fi module under its metal cover, and the wire of its antenna. */
const radio = `<rect x="70" y="394" width="90" height="94" rx="4" fill="#c3cacc"/><rect x="74" y="398" width="82" height="86" rx="3" fill="#d7dddd"/>${text(middle, 438, 'Wi-Fi', { class: 'part-text small strong' })}${text(middle, 462, 'Bluetooth', { class: 'part-text small' })}
  <path d="M86 560v-52h14v34h16v-34h16v34h14v-34" fill="none" stroke="#c8a951" stroke-width="5"/>`;

/** word: what follows "Pico" on the board. chip: the name on the chip. color: of the board. flash: its megabytes. wifi: the two W boards. light: the pin number of LED_BUILTIN */
export const pico = ({ word = '', chip, color, flash, wifi = false }) => {
  const light = wifi ? 64 : 25;
  const wifiUses = 'it belongs to the Wi-Fi chip';
  return {
    maker: 'Raspberry Pi', left, right, width, height, top: 38, usb: true, flash, psram: 0, schemes: picoSchemes(flash), ...(wifi ? { wireless: true, wifi: 'WiFi.h' } : {}),
    prints: { EN_3V3: '3V3_EN', '3V3': '3V3(OUT)', GNDA: 'AGND' },
    names: names(light), better: { RX: 9, TX: 8 },   // Serial2: most sketches for the ESP32 use this name, too
    hidden: { LED: { gpio: light, x: 73, y: 49 } },
    inside: wifi ? '23 24 25 29' : '23 24 29',
    uses: {
      ...(wifi ? { 23: wifiUses, 24: wifiUses, 25: wifiUses, 29: wifiUses } : { 23: 'sets how the power supply works', 24: 'is HIGH while the USB cable gives power', 25: 'the light on the board', 29: 'measures the voltage of VSYS' }),
      VSYS: 'the power of the board: 1.8 to 5.5 V, about 4.7 V with the USB cable', EN_3V3: 'connected with GND, it switches the board off', RUN: 'connected with GND, it restarts the chip', ADC_VREF: 'the reference voltage for analogRead()'
    },
    // The light: green, with a resistor of 470 ohms to GND.
    led: { gpio: light, on: 1, volts: 2.2, ohms: 470, colors: ['#4f6b54', '#7dff8a'] }, boot: null,
    draw: () => `<rect x="4" y="8" width="${width - 8}" height="${height - 10}" rx="12" fill="${color}"/>${hole(68, 20)}${hole(width - 68, 20)}${hole(68, height - 18)}${hole(width - 68, height - 18)}
      <rect x="79" y="0" width="72" height="56" rx="6" fill="#c3cacc"/><rect x="79" y="0" width="72" height="8" rx="4" fill="#9aa5a9"/><path d="M93 30h44" stroke="#9aa5a9" stroke-width="3" stroke-linecap="round"/>
      <circle cx="73" cy="49" r="18" class="glow" fill="#4dff6a" data-id="glow"/><rect x="67" y="42" width="12" height="15" rx="2" fill="#4f6b54" data-id="led"/>${text(75, 77, 'LED', small)}
      ${press({ hold: 'boot' }, 'Button BOOTSEL: press', '<rect x="75" y="112" width="30" height="34" rx="3" fill="#d7dddd" stroke="#8d989c"/><circle cx="90" cy="129" r="9" fill="#f7f9f8" stroke="#8d989c"/>')}${text(92, 164, 'BOOTSEL', small)}
      <rect x="80" y="222" width="70" height="70" rx="4" fill="#15191c"/><circle cx="89" cy="283" r="3" fill="#4a5358"/>${text(middle, 253, chip, { class: 'part-text light small strong' })}${text(middle, 276, 'simulated', small)}
      <rect x="88" y="188" width="34" height="22" rx="2" fill="#0b0e10"/><rect x="130" y="184" width="14" height="30" rx="4" fill="#c3cacc"/>
      ${text(middle, wifi ? 322 : 340, 'Pico', { class: 'part-text light board-name' })}${word ? text(middle, wifi ? 342 : 362, word, { class: 'part-text light strong' }) : ''}
      ${wifi ? `${debug(370)}${radio}` : debug(551)}`
  };
};
