import { press, text } from '../shared.mjs';
// The XIAO family of Seeed Studio: 21 x 17.8 mm, the USB socket at the top, seven pins on each side. All of them have their pins in the same
// places, so what works on one often fits on the next. Drawn by us from the sizes on the maker's page, in the look of this simulator.
const width = 200, height = 274;
const button = (what, letter, label, x, y) => press(what, label, `<rect x="${x - 14}" y="${y - 12}" width="28" height="24" rx="4" fill="#d7dddd" stroke="#8d989c"/>${text(x, y + 5, letter, { class: 'part-text small strong' })}`);

/** buttons: 'top' (beside the USB socket) or 'bottom'. led: the color of the glow, if the board has a light for the sketch. cover: a picture instead of the metal box with the chip. more: other things on the board */
export const xiao = ({ word, buttons, led, more = '', cover }) => {
  const top = buttons === 'top' ? 76 : 62, at = buttons === 'top' ? 32 : height - 24, shield = buttons === 'top' ? 92 : 76;
  const names = (y, light = '') => `${text(100, y, 'XIAO', { class: `part-text${light} board-name` })}${text(100, y + 22, word, { class: `part-text${light} small` })}`;
  return {
    maker: 'Seeed Studio', left: '', right: '', width, height, top,
    draw: () => `<rect x="6" y="10" width="${width - 12}" height="${height - 12}" rx="14" fill="#1b2126"/>
      <rect x="64" y="0" width="72" height="44" rx="6" fill="#c3cacc"/><rect x="64" y="0" width="72" height="8" rx="4" fill="#9aa5a9"/><path d="M78 26h44" stroke="#9aa5a9" stroke-width="3" stroke-linecap="round"/>
      ${cover ? cover(names) : `<rect x="62" y="${shield}" width="76" height="112" rx="4" fill="#c3cacc"/><rect x="65" y="${shield + 3}" width="70" height="106" rx="3" fill="#d7dddd"/>${names(shield + 42)}${text(100, shield + 88, 'simulated', { class: 'part-text small' })}`}
      ${led ? `${text(84, 69, 'LED', { class: 'part-text light small' })}<circle cx="112" cy="64" r="18" class="glow" fill="${led}" data-id="glow"/><rect x="105" y="59" width="14" height="10" rx="2" fill="#4a4f52" data-id="led"/>` : ''}${more}
      ${button({ action: 'restart' }, 'R', 'Button R: restart the board', 34, at)}${button({ hold: 'boot' }, 'B', 'Button B (boot): press', width - 34, at)}`
  };
};
/** The small round socket for an antenna. */
export const antenna = (x, y) => `<rect x="${x - 9}" y="${y - 9}" width="18" height="18" rx="2" fill="#c3cacc"/><circle cx="${x}" cy="${y}" r="7" fill="#c8a951"/><circle cx="${x}" cy="${y}" r="2.5" fill="#1b2126"/>`;
