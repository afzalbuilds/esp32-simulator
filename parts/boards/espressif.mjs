import { press, text } from '../shared.mjs';
// The official boards of Espressif: the module with its antenna at the top, the USB sockets at the bottom, a long row of pins on each side.
// Names and places of the pins: "Header Block" and "Pin Layout" in the guides, https://docs.espressif.com/projects/esp-dev-kits/en/latest/.
// Drawn by us, in the look of this simulator.
const width = 250, top = 62, step = 27, word = { class: 'part-text light small' };
const button = (what, name, label, x, y) => press(what, label, `<rect x="${x - 16}" y="${y - 16}" width="32" height="32" rx="4" fill="#c3cacc"/><circle cx="${x}" cy="${y}" r="9" fill="#2c3438"/>`) + text(x, y + 34, name, word);
/** A light with a chip inside, for every color. board.mjs changes its color. */
const rgbLight = (x, y, gpio) => `${text(x, y - 18, `RGB ${gpio}`, word)}<circle cx="${x}" cy="${y}" r="26" class="glow" data-id="rgb-glow"/><rect x="${x - 11}" y="${y - 11}" width="22" height="22" rx="3" fill="#e8ebe8"/><circle cx="${x}" cy="${y}" r="8" fill="#c9cfcc" data-id="rgb"/>`;

/** name: the second line on the module. pins: how many on each side. high: the module. reset: [what is printed at the button that restarts the board, its side]. sockets: their names, from the left. rgb: [the side of the light, its GPIO] */
export const espressif = ({ name, pins, high = 150, reset: [printed, side], sockets = [''], rgb }) => {
  const height = top + (pins - 1) * step + 42, low = height - 80, middle = high + (low - high) / 2 + 14, at = where => where === 'left' ? 88 : 162, power = at(rgb?.[0] === 'left' ? 'right' : 'left');
  return {
    maker: 'Espressif', width, height, top,
    draw: () => `<rect x="6" y="14" width="${width - 12}" height="${height - 20}" rx="10" fill="#1b2126"/>
    <rect x="62" y="0" width="126" height="${high}" rx="4" fill="#0f1417"/><path d="M76 34V12h20v18h16V12h20v18h16V12h22v22" fill="none" stroke="#c8a951" stroke-width="4"/>
    <rect x="68" y="42" width="114" height="${high - 46}" rx="3" fill="#c3cacc"/><rect x="72" y="46" width="106" height="${high - 54}" rx="2" fill="#d7dddd"/>${text(125, 84, 'ESP32', { class: 'part-text board-name' })}${text(125, 106, name, { class: 'part-text small strong' })}${text(125, 126, 'simulated', { class: 'part-text small' })}
    ${rgb ? rgbLight(at(rgb[0]), high + 46, rgb[1]) : ''}<circle cx="${power}" cy="${high + 46}" r="6" fill="#e5322d"/>${text(power, high + 28, 'power', word)}
    <rect x="103" y="${middle - 22}" width="44" height="44" rx="3" fill="#0b0e10" transform="rotate(45 125 ${middle})"/>
    ${button({ action: 'restart' }, printed, `Button ${printed}: restart the board`, at(side), low)}${button({ hold: 'boot' }, 'BOOT', 'Button BOOT: press', at(side === 'left' ? 'right' : 'left'), low)}
    ${sockets.map((s, i) => { const x = sockets.length > 1 ? [88, 162][i] : 125; return `<rect x="${x - 28}" y="${height - 36}" width="56" height="34" rx="4" fill="#c3cacc"/>${s ? text(x, height - 13, s, { class: 'part-text small strong' }) : ''}`; }).join('')}`
  };
};
