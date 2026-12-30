import { press, text } from '../shared.mjs';
// The shape of the Arduino Uno: 68.6 x 53.4 mm, the sockets at the top and the bottom edge, with the wider step between 8 and 7.
// The Uno R3, the Uno R4 WiFi and the Uno R4 Minima have these places, so a part that fits on one of them fits on the next.
// 27 points are 2.54 mm. Drawn by us from the pinouts and pictures of the maker, in the look of this simulator.
const width = 729, height = 567, top = 27, bottom = 540;
const hole = (x, y) => `<circle cx="${x}" cy="${y}" r="13" fill="#c8a951"/><circle cx="${x}" cy="${y}" r="9" fill="#e7ece6"/>`;
/** The black plastic of a socket with "count" pins, the first one at x. */
export const strip = (x, y, count) => `<rect x="${x - 14}" y="${y - 13}" width="${(count - 1) * 27 + 28}" height="26" rx="3" fill="#0b0e10"/>`;
/** A small black header with two rows of metal pins, for example ICSP. */
export const header = (x, y, across, down) => `<rect x="${x}" y="${y}" width="${across * 18 + 6}" height="${down * 18 + 6}" rx="3" fill="#0b0e10"/>${Array.from({ length: across * down }, (_, i) => `<rect x="${x + 8 + (i % across) * 18}" y="${y + 8 + Math.floor(i / across) * 18}" width="8" height="8" fill="#c8a951"/>`).join('')}`;
/** A small light that the simulator does not switch: its name and its place. */
export const lamp = (x, y, label, id, color = '#5d5636') => `${text(x - 20, y + 10, label, { class: 'part-text light small' })}<rect x="${x}" y="${y}" width="14" height="10" rx="2" fill="${color}"${id ? ` data-id="${id}"` : ''}/>`;
/** The light L: the sketch switches it. */
export const lightL = (x, y, color = '#ffcf3a') => `${text(x - 20, y + 10, 'L', { class: 'part-text light small' })}<circle cx="${x + 7}" cy="${y + 5}" r="18" class="glow" fill="${color}" data-id="glow"/><rect x="${x}" y="${y}" width="14" height="10" rx="2" fill="#5d5636" data-id="led"/>`;
/** The round socket for a power supply, and the metal socket of a USB cable. */
const jack = `<rect x="0" y="432" width="134" height="94" rx="8" fill="#15191c"/><rect x="0" y="446" width="30" height="66" rx="4" fill="#2b3136"/><rect x="112" y="440" width="12" height="78" fill="#9aa5a9"/>`;
const sockets = {
  b: `<rect x="0" y="100" width="100" height="124" rx="4" fill="#c3cacc"/><rect x="0" y="100" width="100" height="12" fill="#9aa5a9"/><rect x="0" y="212" width="100" height="12" fill="#9aa5a9"/><path d="M14 126v72" stroke="#9aa5a9" stroke-width="6" stroke-linecap="round"/>`,
  c: `<rect x="0" y="128" width="74" height="84" rx="10" fill="#c3cacc"/><rect x="0" y="140" width="62" height="60" rx="6" fill="#9aa5a9"/><path d="M14 154v32" stroke="#4a4f52" stroke-width="8" stroke-linecap="round"/>`
};

/** color: of the board. first: the first pin of the lower socket. usb: 'b' or 'c'. digital: the middle of the word DIGITAL. body: everything else on the board. more: more sockets, and their pins */
export const uno = ({ color, first, usb, digital, body, more = [] }) => ({
  maker: 'Arduino', left: '', right: '', width, height, top, above: 4,
  sockets: [
    // The lower socket comes first: A4 and A5 are the names of these pins, SDA and SCL at the top are the same two.
    { side: 'bottom', x: 297, y: bottom, pins: `${first} IOREF RST 3V3 5V GND.2 GND.3 VIN` }, { side: 'bottom', x: 540, y: bottom, pins: 'A0=14 A1=15 A2=16 A3=17 A4=18 A5=19' },
    { side: 'top', x: 200, y: top, pins: 'SCL=19 SDA=18 AREF GND.1 13 12 11 10 9 8' }, { side: 'top', x: 486, y: top, pins: '7 6 5 4 3 2 1 0' }, ...more
  ],
  prints: { 11: '~11', 10: '~10', 9: '~9', 6: '~6', 5: '~5', 3: '~3', 1: 'TX→1', 0: 'RX←0', RST: 'RESET', '3V3': '3.3V', VIN: 'Vin', NC: '' },
  draw: () => `<path d="M14 4H682q8 0 8 8V130L724 164V500L690 534V555q0 8 -8 8H14q-8 0 -8 -8V12q0 -8 8 -8Z" fill="${color}"/>
    ${hole(163, 36)}${hole(147, 529)}${hole(702, 194)}${hole(702, 484)}${jack}${sockets[usb]}
    ${strip(200, top, 10)}${strip(486, top, 8)}${strip(297, bottom, 8)}${strip(540, bottom, 6)}
    ${text(digital, 108, 'DIGITAL (PWM ~)', { class: 'part-text light small strong' })}${text(392, 474, 'POWER', { class: 'part-text light small strong' })}${text(607, 474, 'ANALOG IN', { class: 'part-text light small strong' })}
    ${text(687, 226, 'ICSP', { class: 'part-text light small' })}${header(666, 234, 2, 3)}
    ${press({ action: 'restart' }, 'Button RESET: restart the board', '<rect x="44" y="20" width="60" height="56" rx="6" fill="#c3cacc" stroke="#8d989c"/><circle cx="74" cy="48" r="17" fill="#f7f9f8" stroke="#8d989c"/>')}${text(74, 94, 'RESET', { class: 'part-text light small' })}
    ${body}`
});
