// Small pictures for the page: a part, a board, or the circuit of a project. They come from the same drawings as the circuit itself,
// so a new part and a new example have a picture without more work. The page shows them as images, so nothing in them can be clicked or can run.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boardOf } from '../parts/boards/index.mjs';
import { carriedBy, create, parts, pinsOf, sizeOf } from '../parts/index.mjs';
import { wireColors, wirePath } from '../parts/wires.mjs';
import { root } from './build.mjs';

let read = '';   // only when somebody wants a picture: one step of the Dockerfile starts the simulator without the folder web
const style = () => read ||= readFileSync(join(root, 'web', 'drawing.css'), 'utf8');

/** The parts on a board, for example its display. In the page, carry() in web/app.mjs does the same. */
const onBoard = board => carriedBy(board).filter(p => p.carried.at || p.carried.above).map(p => {
  const { at, above } = p.carried, art = `<g transform="${at || above}">${parts[p.type].draw(p)}</g>`;
  return at ? `<g transform="${boardOf(board).transform}">${art}</g>` : art;
}).join('');
const art = p => `<g transform="translate(${p.x} ${p.y})">${parts[p.type].draw(p)}${p.type === 'board' ? onBoard(p) : ''}</g>`;

/** what: { part: type }, { board: name } or a circuit { parts, wires }. The answer is the text of an SVG file. */
export function pictureOf(what) {
  if (what.part !== undefined && !Object.hasOwn(parts, what.part)) throw new Error('This part does not exist.');
  const circuit = what.part ? { parts: [{ id: 'x', type: what.part }] } : what.board ? { parts: [{ id: 'x', type: 'board', props: { model: what.board } }] } : what;
  const all = circuit.parts.map(p => Object.assign(create(p), { x: +p.x || 0, y: +p.y || 0 })), byId = new Map(all.map(p => [p.id, p]));
  const end = name => { const [id, ...rest] = String(name).split('.'), p = byId.get(id), q = p && pinsOf(p)[rest.join('.')]; return q && { x: p.x + q.x, y: p.y + q.y, side: q.side }; };
  const wires = (circuit.wires || []).map(w => { const a = end(w.from), b = end(w.to), via = w.via?.map(([x, y]) => [+x, +y]); return a && b ? { d: wirePath(a, b, via), via, color: wireColors[w.color] || wireColors.green } : null; }).filter(Boolean);
  const xs = all.flatMap(p => [p.x, p.x + sizeOf(p)[0]]).concat(wires.flatMap(w => (w.via || []).map(v => v[0]))), ys = all.flatMap(p => [p.y, p.y + sizeOf(p)[1]]).concat(wires.flatMap(w => (w.via || []).map(v => v[1])));
  // A small part does not get as big as a large one: a resistor stays smaller than a motor.
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], edge = circuit === what ? 24 : 12, w = Math.max(circuit === what ? 0 : 190, x1 - x0 + 2 * edge), h = Math.max(circuit === what ? 0 : 140, y1 - y0 + 2 * edge);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(x0 + x1 - w) / 2} ${(y0 + y1 - h) / 2} ${w} ${h}" width="${w}" height="${h}"><style><![CDATA[${style()}]]></style>${all.map(art).join('')}${wires.map(w => `<path class="wire-edge" d="${w.d}"/><path class="wire" stroke="${w.color}" d="${w.d}"/>`).join('')}</svg>`;
}
