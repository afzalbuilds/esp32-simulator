// Small helpers for drawing parts. Everything returns SVG text.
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
