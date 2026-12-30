// How wires look. Somebody who draws a wire with the mouse gets a curve. After the choice of another board, layWires() looks for new ways: straight
// lines around the parts, so that no wire hides the name of a pin, with few corners, few crossings, and some space between two wires.
import { create, pinsOf, sizeOf } from './index.mjs';

const heading = { right: 0, bottom: 1, left: 2, top: 3 }, toward = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/** A wire without corners: its start, two points that pull it, and its end. a, b: { x, y, side }, "side" says where the wire leaves the part. */
export function curve(a, b) {
  const k = Math.min(150, 26 + Math.hypot(a.x - b.x, a.y - b.y) * 0.38), [ax, ay] = toward[heading[a.side] ?? 1], [bx, by] = b.side ? toward[heading[b.side]] : [0, 0];
  return [[a.x, a.y], [a.x + ax * k, a.y + ay * k], [b.x + bx * k, b.y + by * k], [b.x, b.y]];
}
/** A wire with corner points ("via" in circuit.json) has straight lines and round corners. Other wires are curves. The answer is the "d" of an SVG path. */
export function wirePath(a, b, via) {
  if (via?.length) {
    const all = [a, ...via.map(([x, y]) => ({ x, y })), b]; let d = `M${a.x} ${a.y}`;
    for (let i = 1; i < all.length - 1; i++) {
      const p = all[i - 1], q = all[i], r = all[i + 1], l1 = Math.hypot(q.x - p.x, q.y - p.y) || 1, l2 = Math.hypot(r.x - q.x, r.y - q.y) || 1, c = Math.min(14, l1 / 2, l2 / 2);
      d += `L${q.x - (q.x - p.x) / l1 * c} ${q.y - (q.y - p.y) / l1 * c}Q${q.x} ${q.y} ${q.x + (r.x - q.x) / l2 * c} ${q.y + (r.y - q.y) / l2 * c}`;
    }
    return `${d}L${b.x} ${b.y}`;
  }
  const [p, q, r, s] = curve(a, b).map(c => c.join(' '));
  return `M${p}C${q} ${r} ${s}`;
}
export const wireColors = { green: '#2fae5b', yellow: '#f0b429', blue: '#3c7ff0', orange: '#ee7d22', purple: '#9b5de0', white: '#eef2f0', red: '#e23b32', black: '#2a3237' };

// A net of lines lies over the circuit, and every piece of it has a price: 1 for each unit of its length, and more for what does not look good.
const STEP = 12, FIRST = 18;   // from one line to the next one, and how far a wire goes straight on before its first corner
const CORNER = 40, CROSSING = 40, OVER_A_PART = 60, NEAR_A_PART = 4, ON_A_WIRE = 24, ON_ITS_TWIN = 4, NEAR_A_WIRE = 1;   // twin: a wire at the same pin

/** Gives new corners to the wires in "list". circuit: as in circuit.json, list: some of its wires. */
export function layWires(circuit, list) {
  const boxes = new Map(circuit.parts.map(entry => { const p = create(entry), [w, h] = sizeOf(p); return [p.id, { x: p.x, y: p.y, right: p.x + w, bottom: p.y + h, pins: pinsOf(p) }]; })), all = [...boxes.values()];
  const end = name => {
    const [id, ...pin] = name.split('.'), box = boxes.get(id), q = box?.pins[pin.join('.')]; if (!q) return null;
    const x = box.x + q.x, y = box.y + q.y, d = heading[q.side] ?? 1;
    return { x, y, side: q.side, d, out: [[box.right + FIRST, y], [x, box.bottom + FIRST], [box.x - FIRST, y], [x, box.y - FIRST]][d] };
  };
  const ends = new Map(circuit.wires.map(w => [w, [end(w.from), end(w.to)]]).filter(([, e]) => e[0] && e[1]));
  const pieces = points => points.slice(1).map((q, i) => { const p = points[i]; return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]; }).filter(([x0, y0, x1, y1]) => (x0 === x1) !== (y0 === y1));
  const lines = new Map([...ends].map(([w, [a, b]]) => [w, list.includes(w) ? pieces([[a.x, a.y], a.out]).concat(pieces([[b.x, b.y], b.out])) : w.via?.length ? pieces([[a.x, a.y], ...w.via, [b.x, b.y]]) : []]));
  const x0 = Math.min(...all.map(b => b.x)) - 100, y0 = Math.min(...all.map(b => b.y)) - 100, x1 = Math.max(...all.map(b => b.right)) + 100, y1 = Math.max(...all.map(b => b.bottom)) + 100;

  /** The price of a straight piece. others: the pieces of the other wires, [x0, y0, x1, y1, twin] */
  const price = (x0, y0, x1, y1, others) => {
    const length = x1 - x0 + y1 - y0, upright = x0 === x1; let sum = length;
    for (const b of all) if (x1 > b.x - 10 && x0 < b.right + 10 && y1 > b.y - 10 && y0 < b.bottom + 10) sum += length * (x1 > b.x && x0 < b.right && y1 > b.y && y0 < b.bottom ? OVER_A_PART : NEAR_A_PART);
    for (const [u0, v0, u1, v1, twin] of others) {
      if ((u0 === u1) === upright) {
        const apart = Math.abs(upright ? u0 - x0 : v0 - y0), along = upright ? Math.min(y1, v1) - Math.max(y0, v0) : Math.min(x1, u1) - Math.max(x0, u0);
        if (apart < 17 && along > 0) sum += along * (apart > 9 ? NEAR_A_WIRE : twin ? ON_ITS_TWIN : ON_A_WIRE);
      } else if (upright ? x0 > u0 - 8 && x0 < u1 + 8 && v0 >= y0 && v0 < y1 : y0 > v0 - 8 && y0 < v1 + 8 && u0 >= x0 && u0 < x1) sum += CROSSING;
    }
    return sum;
  };
  /** The cheapest way from the first corner of one end to the first corner of the other one: its corners. */
  const search = (a, b, others) => {
    const axis = (from, to, own) => { const s = new Set(own); for (let v = from; v <= to; v += STEP) if (own.every(o => Math.abs(o - v) >= STEP / 2)) s.add(v); return Float64Array.from(s).sort(); };
    const xs = axis(x0, x1, [a.out[0], b.out[0]]), ys = axis(y0, y1, [a.out[1], b.out[1]]), w = xs.length, h = ys.length, place = p => ys.indexOf(p[1]) * w + xs.indexOf(p[0]);
    // A state is a place in the net and the direction in which the wire comes there. The last one is the end of the wire, already on its way into the pin.
    const goal = place(b.out), done = w * h * 4, best = new Float64Array(done + 1).fill(Infinity), back = new Int32Array(done + 1).fill(-1), closed = new Uint8Array(done + 1), known = new Float64Array(w * h * 2).fill(NaN), heap = [];
    const far = s => Math.abs(xs[s % w] - b.out[0]) + Math.abs(ys[(s / w) | 0] - b.out[1]);
    const offer = (n, cost, from) => {
      if (cost >= best[n]) return;
      best[n] = cost; back[n] = from;
      const item = [cost + (n === done ? 0 : far(n >> 2)), n]; let i = heap.length;
      for (; i; ) { const up = (i - 1) >> 1; if (heap[up][0] <= item[0]) break; heap[i] = heap[up]; i = up; }
      heap[i] = item;
    };
    const cheapest = () => {
      const top = heap[0], item = heap.pop(); let i = 0;
      if (heap.length) { for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= item[0]) break; heap[i] = heap[c]; i = c; } heap[i] = item; }
      return top[1];
    };
    offer(place(a.out) * 4 + a.d, 0, -1);
    while (heap.length) {
      const n = cheapest(); if (n === done) break; if (closed[n]) continue; closed[n] = 1;
      const s = n >> 2, d = n & 3, x = s % w, y = (s - x) / w;
      if (s === goal && d !== b.d) offer(done, best[n] + (d === (b.d + 2) % 4 ? 0 : CORNER), n);
      for (let e = 0; e < 4; e++) {
        const nx = x + toward[e][0], ny = y + toward[e][1]; if (e === (d + 2) % 4 || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const next = ny * w + nx, piece = 2 * Math.min(s, next) + (e & 1);
        if (Number.isNaN(known[piece])) known[piece] = price(Math.min(xs[x], xs[nx]), Math.min(ys[y], ys[ny]), Math.max(xs[x], xs[nx]), Math.max(ys[y], ys[ny]), others);
        offer(next * 4 + e, best[n] + known[piece] + (e === d ? 0 : CORNER), n);
      }
    }
    const way = [];
    for (let n = back[done]; n >= 0; n = back[n]) way.unshift([xs[(n >> 2) % w], ys[((n >> 2) / w) | 0]]);
    return way;
  };
  const own = list.filter(w => ends.has(w)), long = w => { const [a, b] = ends.get(w); return Math.abs(a.out[0] - b.out[0]) + Math.abs(a.out[1] - b.out[1]); };
  own.sort((v, w) => long(v) - long(w));
  for (let round = 0; round < 3; round++) for (const w of own) {   // from the second time on, every wire knows the ways of the others
    const [a, b] = ends.get(w), twin = v => [v.from, v.to].some(e => e === w.from || e === w.to), others = [...lines].filter(([v]) => v !== w).flatMap(([v, l]) => twin(v) ? l.map(p => [...p, true]) : l);
    const points = [[a.x, a.y], ...search(a, b, others), [b.x, b.y]].filter((p, i, all) => !(i && i < all.length - 1 && [0, 1].some(k => all[i - 1][k] === p[k] && p[k] === all[i + 1][k])));
    lines.set(w, pieces(points)); w.via = points.slice(1, -1).map(p => p.map(Math.round));
    // Two pins that look at each other, one a little higher: a soft curve is better than two small corners.
    if (!w.via.length || w.via.length === 2 && a.d === (b.d + 2) % 4 && Math.abs(a.d & 1 ? a.x - b.x : a.y - b.y) < 16) delete w.via;
  }
}
/** Does this wire go over a part, or over the names of its pins? Only for curves. */
export function hides(circuit, wire) {
  const boxes = circuit.parts.map(entry => { const p = create(entry), [w, h] = sizeOf(p); return { id: p.id, x: p.x, y: p.y, w, h, pins: pinsOf(p) }; });
  const [a, b] = [wire.from, wire.to].map(name => { const [id, ...pin] = name.split('.'), p = boxes.find(q => q.id === id), q = p?.pins[pin.join('.')]; return q && { x: p.x + q.x, y: p.y + q.y, side: q.side }; }); if (!a || !b) return false;
  const [p, q, r, s] = curve(a, b), at = (t, k) => (1 - t) ** 3 * p[k] + 3 * t * (1 - t) ** 2 * q[k] + 3 * t * t * (1 - t) * r[k] + t ** 3 * s[k];
  const inside = (x, y) => boxes.some(o => x > o.x && y > o.y && x < o.x + o.w && y < o.y + o.h && Math.min(Math.hypot(x - a.x, y - a.y), Math.hypot(x - b.x, y - b.y)) > 25);
  return Array.from({ length: 39 }, (_, i) => (i + 1) / 40).some(t => inside(at(t, 0), at(t, 1)));
}
const GAP = 110;   // between a part that has grown and its neighbors, so that five or six wires find a way there. A part with more than eight wires to it gets 12 more for each
const TIGHT = 80;   // nearer than this, many wires find no good way between two parts
/** A part has grown, or it lies in another way now, and other parts are under it. They move away, only as far as they must, and all parts of one side together:
    two parts that did not touch each other do not touch each other after it. id: the part that has grown. was: its old place, { x, y, w, h }.
    Returns the parts and the wires, as new objects where something changed, and "again": the wires that need a new way with layWires(). */
export function makeRoom({ parts, wires }, id, was) {
  const place = p => { const q = create(p), [w, h] = sizeOf(q); return { x: q.x, y: q.y, right: q.x + w, bottom: q.y + h }; }, own = parts.find(p => p.id === id), now = place(own), before = { x: was.x, y: was.y, right: was.x + was.w, bottom: was.y + was.h };
  const others = parts.filter(p => p !== own).map(p => { const b = place(p); return { ...b, id: p.id, left: b.right <= before.x + 1, after: b.x >= before.right - 1, above: b.bottom <= before.y + 1, below: b.y >= before.bottom - 1 }; }), far = { left: 0, after: 0, above: 0, below: 0 };
  const step = o => [(o.after && far.after) - (o.left && far.left), (o.below && far.below) - (o.above && far.above)].map(Number);
  const lack = (o, gap) => { const [dx, dy] = step(o), need = { left: o.right + dx + gap - now.x, after: now.right + gap - o.x - dx, above: o.bottom + dy + gap - now.y, below: now.bottom + gap - o.y - dy }; return Object.values(need).every(n => n > 0) ? need : null; };
  const links = other => wires.filter(w => { const ids = [w.from, w.to].map(e => e.split('.')[0]); return ids.includes(id) && ids.includes(other); }).length;
  const apart = o => Math.max(before.x - o.right, o.x - before.right, before.y - o.bottom, o.y - before.bottom);
  if (!others.some(o => (o.left || o.after || o.above || o.below) && (lack(o, 0) || apart(o) >= TIGHT && lack(o, TIGHT)))) return { parts, wires, again: [] };
  for (const o of others.sort((a, b) => (a.left || a.after) + (a.above || a.below) - (b.left || b.after) - (b.above || b.below))) {   // first those that can only go one way
    const need = lack(o, GAP + 12 * Math.max(0, links(o.id) - 8)), [side] = need ? Object.keys(far).filter(k => o[k]).sort((a, b) => need[a] - need[b]) : [];
    if (side) far[side] += Math.ceil(need[side]);
  }
  const steps = new Map(others.map(o => [o.id, step(o)])), of = end => steps.get(end.split('.')[0]) || [0, 0], again = [];
  const over = (w, [a, b]) => w.via.some((q, i) => { const p = w.via[i - 1]; return p && Math.max(p[0], q[0]) > now.x && Math.min(p[0], q[0]) < now.right && Math.max(p[1], q[1]) > now.y && Math.min(p[1], q[1]) < now.bottom; }) || a[0] !== b[0] || a[1] !== b[1];
  const moved = parts.map(p => { const [dx, dy] = steps.get(p.id) || [0, 0]; return dx || dy ? { ...p, x: Math.round((+p.x || 0) + dx), y: Math.round((+p.y || 0) + dy) } : p; });
  const next = wires.map(w => {
    const ends = [of(w.from), of(w.to)], [[dx, dy]] = ends; if (!w.via?.length || [w.from, w.to].some(e => e.split('.')[0] === id)) return w;
    const shifted = dx || dy ? { ...w, via: w.via.map(([x, y]) => [x + dx, y + dy]) } : w; if (!over(shifted, ends)) return shifted;
    const { via, ...rest } = w; again.push(rest); return rest;
  });
  const free = next.filter(w => !w.via?.length && !again.includes(w) && ![w.from, w.to].some(e => e.split('.')[0] === id)), after = { parts: moved, wires: next };
  for (const w of free) if (!hides({ parts, wires }, w) && hides(after, w)) again.push(w);
  return { ...after, again };
}
