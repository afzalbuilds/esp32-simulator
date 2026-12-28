// Another board for a circuit that is there already. The wires go to the pins that do the same work on the new board, so nobody has to draw them again.
import { parts, pinsOf, sizeOf } from '../index.mjs';
import { range } from './chips.mjs';
import { boardOf, boards, pinOf, usual } from './index.mjs';

/** The work of a pin that belongs to a bus or to a serial port. The libraries take the usual pins of the board for it. */
const works = p => { const k = parts[p.type]; return k.i2c ? { sda: 'SDA', scl: 'SCL' } : k.spi || p.type === 'sd' ? { sck: 'SCK', mosi: 'MOSI', miso: 'MISO' } : p.type === 'max7219' ? { clk: 'SCK', din: 'MOSI' } : k.uart ? { tx: 'RX', rx: 'TX' } : {}; };
/** The GPIO for it. On boards without a USB serial port, Serial0 is the Serial Monitor. There the second port of the board is the free one. */
const gpioFor = (work, b) => !/^[RT]X$/.test(work) || b.usb ? b.names[work] : b.gpio[`${work}2`] ?? b.chip.uart[1][work === 'RX' ? 0 : 1];

/** circuit: as in circuit.json, model: the name of the new board. Returns the new circuit; "write": what must change in the sketch, [[old, new], ...]; and "lost": wires that found no pin. */
export function changeBoard(circuit, model) {
  const list = circuit.parts.some(p => p.type === 'board') ? circuit.parts : [{ id: 'board', type: 'board', x: 0, y: 0 }, ...circuit.parts], old = list.find(p => p.type === 'board'), from = boardOf(old), to = boards.get(model);
  if (!to) throw new Error(`There is no board "${model}". The boards are: ${[...boards.keys()].join(', ')}.`);
  const { model: _, scheme, ...props } = old.props || {}, part = { ...old, props: { ...props, ...(model === usual ? {} : { model }), ...(scheme ? { scheme } : {}) } };
  if (!Object.keys(part.props).length) delete part.props;
  const [w0, h0] = sizeOf({ type: 'board', props: old.props }), [w1, h1] = sizeOf(part);
  part.x = Math.round((+old.x || 0) + (w0 - w1) / 2); part.y = Math.round((+old.y || 0) + (h0 - h1) / 2);   // its middle stays where it is
  const byId = new Map(list.map(p => [p.id, p])), own = `${old.id}.`, isOwn = end => end.startsWith(own), pinName = end => end.slice(own.length);
  // All ends that hang together: a display may get SDA from a sensor, and the sensor gets it from the board.
  const wires = circuit.wires || [], ends = first => { const all = new Set([first]); for (const e of all) for (const w of wires) if (w.from === e || w.to === e) for (const x of [w.from, w.to]) if (!isOwn(x)) all.add(x); return [...all].filter(e => !isOwn(e)); };
  const used = [...new Set(wires.flatMap(w => [w.from, w.to]).filter(isOwn).map(pinName))], place = new Map(), taken = new Set(), write = [], lost = [];
  const give = (name, gpio) => { const pin = gpio === undefined ? undefined : pinOf(gpio, to); if (!pin || taken.has(pin)) return false; taken.add(pin); place.set(name, pin); return true; };
  const say = n => to.numbered ? String(n) : pinOf(n, to), change = (name, gpio) => { if (from.gpio[name] !== gpio) write.push([from.numbered ? String(from.gpio[name]) : name, say(gpio)]); };
  const signals = used.filter(name => typeof from.gpio[name] === 'number');
  for (const name of used) { const kind = from.pins[name]?.kind, same = Object.keys(to.pins).filter(k => to.pins[k].kind === kind); if (kind !== 'gpio' && same.length) place.set(name, same.includes(name) ? name : same[0]); }
  for (const name of signals) {   // first the buses and the serial port
    const work = ends(own + name).map(e => { const [id, ...pin] = e.split('.'), p = byId.get(id); return p && works(p)[pin.join('.')]; }).find(w => w && gpioFor(w, from) === from.gpio[name]);
    if (work && give(name, gpioFor(work, to)) && /^[RT]X$/.test(work)) change(name, gpioFor(work, to));
  }
  for (const name of signals) if (!place.has(name)) give(name, from.gpio[name]);   // then the same number: the sketch stays as it is
  // The others get a free pin. First those without a second job. An input for analog values needs a pin that can read them.
  const { chip, names } = to, analog = range(chip.adc1), was = new Set(range(from.chip.adc1)), later = [[names.SDA, names.SCL, names.RX], [names.TX, names.SCK, names.MISO, names.MOSI], range(`${chip.start} ${chip.boot}`), range(chip.readOnly)];
  const order = Object.keys(to.pins).filter(k => to.pins[k].kind === 'gpio' && !to.pins[k].hidden).map(k => to.gpio[k]), rank = n => later.findLastIndex(l => l.includes(n));
  for (const name of signals.filter(n => !place.has(n)).sort((a, b) => was.has(from.gpio[b]) - was.has(from.gpio[a]))) {
    const reads = was.has(from.gpio[name]), free = order.filter(n => !taken.has(pinOf(n, to)) && (!reads || analog.includes(n))).sort((a, b) => rank(a) - rank(b) || (reads ? 0 : analog.includes(a) - analog.includes(b)));
    if (free.length && give(name, free[0])) change(name, free[0]);
  }
  const kept = wires.map(w => {
    if (!isOwn(w.from) && !isOwn(w.to)) return w;
    const { via, ...rest } = w, next = end => isOwn(end) ? place.has(pinName(end)) ? own + place.get(pinName(end)) : null : end, a = next(w.from), b = next(w.to);   // the corners belong to the old places
    if (a && b) return { ...rest, from: a, to: b };
    lost.push(w); return null;
  }).filter(Boolean);
  around(kept.filter(w => isOwn(w.from) !== isOwn(w.to)), part, end => { const [id, ...pin] = end.split('.'), p = id === part.id ? part : byId.get(id), q = p && pinsOf({ props: {}, ...p })[pin.join('.')]; return q && { x: +p.x + q.x, y: +p.y + q.y, side: q.side, own: p === part }; });
  return { circuit: { ...circuit, parts: list.map(p => p === old ? part : p), wires: kept }, write, lost };
}
/** A wire to a part on the other side goes around the board, above or below it. Else it would hide the names of the pins. */
function around(wires, part, at) {
  const [w, h] = sizeOf(part), top = part.y, bottom = part.y + h, middle = part.x + w / 2, rows = { left: [], right: [] };
  for (const wire of wires) {
    const a = at(wire.from), b = at(wire.to); if (!a || !b) continue;
    const [pin, end] = a.own ? [a, b] : [b, a];
    if (pin.side === 'left' ? end.x > middle : end.x < middle) rows[pin.side].push({ wire, pin, end, up: end.side === 'top' || (end.side !== 'bottom' && Math.abs(end.y - top) < Math.abs(end.y - bottom)) });
  }
  for (const [side, row] of Object.entries(rows)) for (const up of [true, false]) row.filter(r => r.up === up).sort((p, q) => up ? p.pin.y - q.pin.y : q.pin.y - p.pin.y).forEach(({ wire, pin, end }, i) => {
    const far = 30 + 10 * i, out = far + (up ? 0 : 10 * row.filter(r => r.up).length), x = side === 'left' ? pin.x - out : pin.x + out, flat = /left|right/.test(end.side), clear = flat && (up ? end.y < top - 10 : end.y > bottom + 10);   // clear: the end is so far above or below that the wire can go there at its height
    const y = clear ? end.y : up ? Math.min(top - far, end.side === 'top' ? end.y - 20 : Infinity) : Math.max(bottom + far, end.side === 'bottom' ? end.y + 20 : -Infinity), last = end.x + (end.side === 'left' ? -20 : 20);
    const via = [[x, pin.y], [x, y], ...(clear ? [] : flat ? [[last, y], [last, end.y]] : [[end.x, y]])].map(p => p.map(Math.round));
    wire.via = wire.from.startsWith(`${part.id}.`) ? via : via.reverse();
  });
}
/** What somebody must know after it, in one or two sentences, or ''. */
export function changeInWords({ circuit, write, lost }) {
  const label = end => { const [id, ...pin] = end.split('.'), p = circuit.parts.find(q => q.id === id); return p ? `${parts[p.type].label} ${pinsOf({ props: {}, ...p })[pin.join('.')]?.label || pin.join('.')}` : end; }, join = all => all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0];
  const board = circuit.parts.find(p => p.type === 'board'), name = boardOf(board).name;
  return [write.length ? `The ${name} has other pins. In the sketch, write ${join(write.map(([a, b]) => `${b} instead of ${a}`))}.` : '',
    lost.length ? `These wires found no free pin and are gone: ${join([...new Set(lost.map(w => label(w.from.startsWith(`${board.id}.`) ? w.to : w.from)))])}.` : ''].filter(Boolean).join(' ');
}
