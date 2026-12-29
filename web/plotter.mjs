// Draws the numbers that the sketch prints: "name:24.5,other:3", or only numbers with a comma or a space between them.
import { esc } from '/parts/shared.mjs';

const colors = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23'];   // people who see fewer colors can tell neighbors apart, too
const most = 400;   // rows that stay in the picture
const named = /([A-Za-zÀ-ɏ_][\wÀ-ɏ.%°()/-]*(?: [\wÀ-ɏ.%°()/-]+){0,4})\s*[:=]\s*(-?\d+(?:\.\d+)?)(?!\d*[.:]\d)/g, unit = /^(?:°?[CF]|%|k?Pa|hPa|m?V|m?A|lux|[cmk]?m|m?s|°|raw) +(?=\S)/, plain = /^\s*-?\d+(?:\.\d+)?(?:[\s,;]+-?\d+(?:\.\d+)?)*\s*,?\s*$/;

/** The numbers of one line: [[name, value], …] */
export function numbersIn(line) {
  const found = line.includes('://') ? [] : [...line.matchAll(named)].map(m => [m[1].replace(unit, '').slice(0, 24), +m[2]]);
  return found.length ? found : plain.test(line) ? line.match(/-?\d+(?:\.\d+)?/g).map((v, i) => [`value ${i + 1}`, +v]) : [];
}
/** Round numbers for the scale at the side. */
export function scale(low, high, lines = 4) {
  if (low === high) { low -= 1; high += 1; }
  const raw = (high - low) / lines, ten = 10 ** Math.floor(Math.log10(raw)), step = ten * ([1, 2, 5, 10].find(n => n * ten >= raw * 0.999)), digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const from = Math.floor(low / step + 1e-9), to = Math.ceil(high / step - 1e-9);
  return Array.from({ length: to - from + 1 }, (_, i) => ({ value: (from + i) * step, text: ((from + i) * step).toFixed(digits).replace('-', '−') }));
}

export function makePlotter({ canvas, legend, tip }) {
  const pen = canvas.getContext('2d');
  let names = [], hidden = new Set(), rows = [], rest = '', held = null, mouse = null, asked = false, visible = false;
  const show = v => String(+v.toFixed(3)).replace('-', '−');
  const draw = () => { if (visible && !asked) { asked = true; requestAnimationFrame(() => { asked = false; paint(); }); } };

  function paint() {
    const w = canvas.parentElement.clientWidth, h = canvas.parentElement.clientHeight, sharp = devicePixelRatio || 1;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * sharp) || canvas.height !== Math.round(h * sharp)) { canvas.width = Math.round(w * sharp); canvas.height = Math.round(h * sharp); }
    pen.setTransform(sharp, 0, 0, sharp, 0, 0); pen.clearRect(0, 0, w, h);
    pen.font = '500 15px Barlow, "Avenir Next", "Segoe UI", system-ui, sans-serif'; pen.textBaseline = 'middle';
    const all = held || rows, on = names.map((_, i) => i).filter(i => !hidden.has(names[i]));
    if (!names.length) { pen.fillStyle = '#c3d0d4'; pen.textAlign = 'center'; pen.fillText('The plotter draws the numbers that a sketch prints, for example  temperature:24.5,humidity:40', w / 2, h / 2); tip.hidden = true; return; }
    let low = Infinity, high = -Infinity;
    for (const r of all) for (const i of on) if (r.v[i] !== undefined) { low = Math.min(low, r.v[i]); high = Math.max(high, r.v[i]); }
    if (low > high) { low = 0; high = 1; }
    const ticks = scale(low, high, h > 260 ? 6 : 4), left = 22 + Math.max(...ticks.map(t => pen.measureText(t.text).width)), right = w - 20, top = 12, bottom = h - 30, first = ticks[0].value, last = ticks.at(-1).value;
    const x = i => left + (right - left) * (most - all.length + i) / (most - 1), y = v => bottom - (bottom - top) * (v - first) / (last - first);
    pen.lineWidth = 1; pen.textAlign = 'right';
    for (const t of ticks) { pen.strokeStyle = '#2a3b44'; pen.beginPath(); pen.moveTo(left, Math.round(y(t.value)) + 0.5); pen.lineTo(right, Math.round(y(t.value)) + 0.5); pen.stroke(); pen.fillStyle = '#a9bac0'; pen.fillText(t.text, left - 10, y(t.value)); }
    pen.fillText('now', right, h - 13);
    if (all.length > 1) { const ago = (all.at(-1).at - all[0].at) / 1000; pen.textAlign = x(0) > right - 120 ? 'right' : 'left'; if (x(0) < right - 60) pen.fillText(`${ago < 10 ? ago.toFixed(1) : Math.round(ago)} s ago`, x(0), h - 13); }
    pen.lineWidth = 2; pen.lineJoin = pen.lineCap = 'round';
    for (const i of on) {
      pen.strokeStyle = colors[i]; pen.beginPath();
      let started = false, at = 0;
      all.forEach((r, n) => { if (r.v[i] === undefined) return; started ? pen.lineTo(x(n), y(r.v[i])) : pen.moveTo(x(n), y(r.v[i])); started = true; at = n; });
      pen.stroke();
      if (started) dot(x(at), y(all[at].v[i]), colors[i]);
    }
    const n = mouse === null ? -1 : Math.round((mouse - left) / (right - left) * (most - 1) - (most - all.length));
    if (n >= 0 && n < all.length) {
      pen.strokeStyle = '#c3d0d4'; pen.lineWidth = 1; pen.beginPath(); pen.moveTo(x(n), top); pen.lineTo(x(n), bottom); pen.stroke();
      for (const i of on) if (all[n].v[i] !== undefined) dot(x(n), y(all[n].v[i]), colors[i]);
      tip.innerHTML = on.filter(i => all[n].v[i] !== undefined).map(i => `<p><i style="background:${colors[i]}"></i>${esc(names[i])}<b>${show(all[n].v[i])}</b></p>`).join('');
      tip.hidden = false; tip.style.left = `${x(n) > w / 2 ? x(n) - tip.offsetWidth - 14 : x(n) + 14}px`; tip.style.top = '10px';
    } else tip.hidden = true;
    for (const b of legend.children) { const i = names.indexOf(b.dataset.name), v = all.findLast(r => r.v[i] !== undefined)?.v[i]; b.lastChild.textContent = v === undefined ? '' : show(v); }
  }
  function dot(x, y, color) { pen.fillStyle = '#10191e'; pen.beginPath(); pen.arc(x, y, 6, 0, 7); pen.fill(); pen.fillStyle = color; pen.beginPath(); pen.arc(x, y, 4, 0, 7); pen.fill(); }
  function names_() { legend.innerHTML = names.map((n, i) => `<button data-name="${esc(n)}" aria-pressed="${!hidden.has(n)}" title="Show or hide this curve"><i style="background:${colors[i]}"></i><span>${esc(n)}</span><b></b></button>`).join(''); }

  legend.addEventListener('click', e => { const n = e.target.closest('button')?.dataset.name; if (!n) return; if (!hidden.delete(n)) hidden.add(n); names_(); draw(); });
  canvas.addEventListener('pointermove', e => { mouse = e.offsetX; draw(); });
  canvas.addEventListener('pointerleave', () => { mouse = null; draw(); });
  new ResizeObserver(draw).observe(canvas.parentElement);
  return {
    add(text) {
      const lines = (rest + text).split('\n');
      rest = lines.pop().slice(-300);
      let changed = false;
      for (const line of lines) {
        if (line.startsWith('---')) continue;   // the simulator says something
        for (const [name, value] of numbersIn(line.replace(/\r$/, ''))) {
          let i = names.indexOf(name);
          if (i < 0) { if (names.length === colors.length) continue; i = names.push(name) - 1; names_(); }
          let row = rows.at(-1);
          if (!row || row.v[i] !== undefined) { rows.push(row = { at: Date.now(), v: [] }); if (rows.length > most) rows.shift(); }   // a sketch can print its numbers in one line or in several
          row.v[i] = value; changed = true;
        }
      }
      if (changed) draw();
    },
    clear() { names = []; hidden = new Set(); rows = []; rest = ''; if (held) held = []; names_(); draw(); },
    pause(on) { held = on ? rows.map(r => ({ at: r.at, v: [...r.v] })) : null; draw(); },
    show(on) { visible = on; draw(); }
  };
}
