// Small helpers for drawing parts. Everything returns SVG text.
/** There are many sensors, so the list of parts has three groups for them. */
export const SENSORS = { air: 'Sensors: temperature and air', move: 'Sensors: movement and distance', more: 'Sensors: light, water and more' };
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const text = (x, y, s, o = {}) => `<text x="${x}" y="${y}" class="${o.class || 'part-text'}" text-anchor="${o.anchor || 'middle'}"${o.id ? ` data-id="${o.id}"` : ''}>${esc(s)}</text>`;

/** A slider that the page can move with the mouse and the arrow keys. `name` is the key in part.input. */
export function slider(name, o) {
  return `<g class="slider" data-slide="${name}" data-min="${o.min}" data-max="${o.max}" data-step="${o.step || 1}" data-x="${o.x}" data-w="${o.w}"
    role="slider" tabindex="0" aria-label="${esc(o.label)}" aria-valuemin="${o.min}" aria-valuemax="${o.max}">
    <rect x="${o.x - 12}" y="${o.y - 15}" width="${o.w + 24}" height="30" fill="transparent"/>
    <rect x="${o.x}" y="${o.y - 3}" width="${o.w}" height="6" rx="3" class="slider-track"/>
    <circle cx="${o.x}" cy="${o.y}" r="10" class="slider-knob"/></g>`;
}
export function moveSlider(root, name, value) {
  const g = root.querySelector(`[data-slide="${name}"]`);
  if (!g) return;
  const { min, max, x, w } = g.dataset, share = (value - min) / (max - min);
  g.querySelector('circle').setAttribute('cx', +x + share * w);
  g.setAttribute('aria-valuenow', value);
}
export const set = (root, id, value) => { const e = root.querySelector(`[data-id="${id}"]`); if (e && e.textContent !== value) e.textContent = value; };
/** The body of a module: a board with a hole in each corner. */
export const pcb = (w, h, fill = '#1f5f9e', holes = true) => `<rect x="3" y="3" width="${w - 6}" height="${h - 6}" rx="8" fill="${fill}"/>${holes ? [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#0004"/>`).join('') : ''}`;
/** Golden pads with the names of the pins next to them. */
export const pads = (pins, o = {}) => Object.values(pins).filter(q => !q.hidden).map(q => {
  const [dx, dy, anchor] = { left: [12, 5, 'start'], right: [-12, 5, 'end'], top: [0, 24, 'middle'], bottom: [0, -13, 'middle'] }[q.side], name = (x, y, anchor) => text(x, y, q.label, { anchor, class: `part-text small ${o.dark ? '' : 'light'}` });
  return `<circle cx="${q.x}" cy="${q.y}" r="6" class="pad"/>${q.upward ? `<g transform="translate(${q.x + 5} ${q.y + dy}) rotate(-90)">${name(0, 0, q.side === 'top' ? 'end' : 'start')}</g>` : name(q.x + dx, q.y + dy, anchor)}`;
}).join('');
/** Pins in a row. names: { key: label } */
export const row = (names, side, x, y, step) => Object.fromEntries(Object.entries(names).map(([k, label], i) => [k, { x: side === 'left' || side === 'right' ? x : x + i * step, y: side === 'left' || side === 'right' ? y + i * step : y, side, label }]));
/** A sketch turns its picture with setRotation(). The display must lie in the same way, or the picture is upside down, as on a table. How often it is turned to the right, when it is drawn as for setRotation(1). */
export const lying = { 'for setRotation(0)': 1, 'for setRotation(1)': 0, 'for setRotation(2)': 3, 'for setRotation(3)': 2 }, usualPosition = 'for setRotation(1)';
/** A module that lies on the table in another way: "quarters" says how often it is turned to the right. w, h, pins: as it is drawn. The names of the pins stay readable: those at the top and at the bottom go upward. */
export function turned(quarters, w, h, pins) {
  const spot = ({ x, y }) => [{ x, y }, { x: h - y, y: x }, { x: w - x, y: h - y }, { x: y, y: w - x }][quarters], sides = ['top', 'right', 'bottom', 'left'];
  return { size: quarters % 2 ? [h, w] : [w, h], transform: ['', `translate(${h} 0) rotate(90)`, `translate(${w} ${h}) rotate(180)`, `translate(0 ${w}) rotate(270)`][quarters],
    pins: Object.fromEntries(Object.entries(pins).map(([k, q]) => { const side = sides[(sides.indexOf(q.side) + quarters) % 4]; return [k, { ...q, ...spot(q), side, upward: side === 'top' || side === 'bottom' }]; })) };
}
/** The picture of a display. The server makes it, see server/png.mjs. */
export const screen = (x, y, w, h, back = '#05090b', id = 'screen') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${back}"/><image data-id="${id}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" class="pixels"/>`;
export function showScreen(root, image, id = 'screen') {
  const e = root.querySelector(`[data-id="${id}"]`);
  if (!e || e.last === image) return;
  e.last = image;
  if (image) e.setAttribute('href', image); else e.removeAttribute('href');
}
/** The glass of a touch display, w by h points. Put it into the same <g> as the picture. name: the key in part.input. It is "x y" while a finger is there, else ''. */
export const glass = (name, w, h, label) => `<g data-touch="${name}" data-w="${w}" data-h="${h}" data-at="${w / 2} ${h / 2}" role="application" tabindex="0" aria-label="${esc(label)}"><rect width="${w}" height="${h}" fill="transparent"/><circle r="9" class="finger"/></g>`;
/** The ring shows where the finger is. Without a finger it waits where the arrow keys have moved it. */
export function showFinger(root, name, value) {
  const g = root.querySelector(`[data-touch="${name}"]`), c = g.querySelector('circle'), [x, y] = (value || g.dataset.at).split(' ');
  c.setAttribute('cx', x); c.setAttribute('cy', y); c.classList.toggle('on', !!value);
}
/** Turns the power of a module on and off. Without power it forgets everything. Use it in after(). */
export function power(c, p, least = 2.9, plus = 'vcc', minus = 'gnd') {
  const v = c.volts(plus, minus), on = v >= least, changed = on !== !!p.mem.on;
  if (!on && p.mem.on) p.mem = { out: {} };
  p.mem.on = on; p.mem.volts = v;
  return changed;
}
/** What to say when a module has some power, but not enough. */
export const weak = (p, least, text) => p.mem.volts > 1 && p.mem.volts < least ? text : p.mem.volts < -0.5 ? 'Plus and minus are swapped.' : '';
/** A place that does something when it is pressed. what: { hold: 'key', value: '5' } or { toggle: 'on' } or { add: 'turn', by: 1 } */
export const press = (what, label, inside) => `<g ${Object.entries(what).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')} role="button" tabindex="0" aria-label="${esc(label)}">${inside}</g>`;
export const legs = (pins, long = 14) => `<path d="${Object.values(pins).filter(q => !q.hidden).map(q => `M${q.x} ${q.y}${{ left: `h${long}`, right: `h-${long}`, top: `v${long}`, bottom: `v-${long}` }[q.side]}`).join('')}" class="leg"/>`;
export const round = (v, digits = 0) => Math.round(v * 10 ** digits) / 10 ** digits;
