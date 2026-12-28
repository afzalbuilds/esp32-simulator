// Another board for a circuit that is there already. The wires go to the pins that do the same work on the new board, so nobody has to draw them again.
import { parts, pinsOf, sizeOf } from '../index.mjs';
import { hides, layWires } from '../wires.mjs';
import { range } from './chips.mjs';
import { behind, boardOf, boards, numberOf, pinOf, usual } from './index.mjs';
import { schemesOf } from './schemes.mjs';

/** The work of a pin that belongs to a bus or to a serial port. The libraries take the usual pins of the board for it. */
const works = p => { const k = parts[p.type]; return k.i2c ? { sda: 'SDA', scl: 'SCL' } : k.spi || p.type === 'sd' ? { sck: 'SCK', mosi: 'MOSI', miso: 'MISO' } : p.type === 'max7219' ? { clk: 'SCK', din: 'MOSI' } : k.uart ? { tx: 'RX', rx: 'TX' } : {}; };
/** The GPIO for it. On boards without a USB serial port, Serial0 is the Serial Monitor. There another port is free. On the first ESP32 everybody uses GPIO 16 and 17. */
const gpioFor = (work, b) => !/^[RT]X$/.test(work) || b.usb ? b.names[work] : (b.chipId === 'esp32' ? [16, 17] : b.chip.uart[1])[work === 'RX' ? 0 : 1];

/** circuit: as in circuit.json, model: the name of the new board, draw: look for new ways for the wires, too (that takes a moment, and only somebody who looks at the circuit needs it). Returns the new circuit; "write": what must change in the sketch, [[old, new], ...]; "bus": the same for the pins of I2C and SPI, which most sketches do not write down; and "lost": wires that found no pin. */
export function changeBoard(circuit, model, draw = false) {
  const list = circuit.parts.some(p => p.type === 'board') ? circuit.parts : [{ id: 'board', type: 'board', x: 0, y: 0 }, ...circuit.parts], old = list.find(p => p.type === 'board'), from = boardOf(old), to = boards.get(model);
  if (!to) throw new Error(`There is no board "${model}". The boards are: ${[...boards.keys()].join(', ')}.`);
  const { model: _, scheme, numbering, ...props } = old.props || {}, part = { ...old, props: { ...props, ...(model === usual ? {} : { model }), ...(Object.hasOwn(schemesOf(to), scheme || '') ? { scheme } : {}) } };
  if (!Object.keys(part.props).length) delete part.props;
  const [w0, h0] = sizeOf({ type: 'board', props: old.props }), [w1, h1] = sizeOf(part);
  part.x = Math.round((+old.x || 0) + (w0 - w1) / 2); part.y = Math.round((+old.y || 0) + (h0 - h1) / 2);   // its middle stays where it is
  const byId = new Map(list.map(p => [p.id, p])), own = `${old.id}.`, isOwn = end => end.startsWith(own), pinName = end => end.slice(own.length);
  // All ends that hang together: a display may get SDA from a sensor, and the sensor gets it from the board.
  const wires = circuit.wires || [], ends = first => { const all = new Set([first]); for (const e of all) for (const w of wires) if (w.from === e || w.to === e) for (const x of [w.from, w.to]) if (!isOwn(x)) all.add(x); return [...all].filter(e => !isOwn(e)); };
  const used = [...new Set(wires.flatMap(w => [w.from, w.to]).filter(isOwn).map(pinName))], place = new Map(), taken = new Set(), write = [], bus = [], lost = [];
  const give = (name, gpio) => { const pin = gpio === undefined ? undefined : pinOf(gpio, to); if (!pin || taken.has(pin) || to.pins[pin].kind !== 'gpio') return false; taken.add(pin); place.set(name, pin); return true; };
  // The sketch has numbers for a board with the numbers of the GPIOs, and names for the others. "means": what the same words are on the new board. On an Arduino Nano ESP32, 4 is D4 and not GPIO 4.
  const words = name => from.numbered ? String(from.gpio[name]) : name, means = name => from.numbered ? behind(from.gpio[name], to) : to.names[name] ?? (to.numbered ? undefined : to.gpio[name]);
  const change = (name, gpio, list = write) => { if (means(name) !== gpio) list.push([words(name), to.numbered ? String(gpio) : pinOf(gpio, to)]); };
  const signals = used.filter(name => typeof from.gpio[name] === 'number');
  for (const name of signals) {   // first the buses and the serial port
    const work = ends(own + name).map(e => { const [id, ...pin] = e.split('.'), p = byId.get(id); return p && works(p)[pin.join('.')]; }).find(w => w && gpioFor(w, from) === from.gpio[name]);
    if (work && give(name, gpioFor(work, to))) change(name, gpioFor(work, to), /^[RT]X$/.test(work) ? write : bus);
  }
  // A part with an analog value needs a pin that can measure it, and a touch field one that feels a finger. On a board without a USB serial port, two pins belong to the Serial Monitor.
  const { chip, names } = to, analog = range(chip.adc1), touch = range(chip.touch), was = new Set(range(from.chip.adc1)), readOnly = range(chip.readOnly), monitor = [...(to.usb || !from.usb && from.chipId === to.chipId ? [] : chip.uart[0]), ...['red', 'green', 'blue'].map(color => to.trio?.[color])];   // and not where the board has a light of its own
  const needs = new Map(signals.map(name => [name, ends(own + name).map(e => { const [id, ...pin] = e.split('.'), type = byId.get(id)?.type; return type === 'touch' ? 'touch' : parts[type]?.analog?.includes(pin.join('.')) ? 'analog' : ''; }).find(Boolean) || '']));
  const fits = (name, n) => !monitor.includes(n) && (needs.get(name) !== 'analog' || analog.includes(n)) && (needs.get(name) !== 'touch' || !touch.length || touch.includes(n));
  // Then those that can stay, so that the sketch stays as it is. A name that the new board does not know can at least keep its GPIO, when the new board has the numbers of the GPIOs.
  // But a light must not stay at a pin for analog values when a sensor would find none after it.
  const order = Object.keys(to.pins).filter(k => to.pins[k].kind === 'gpio' && !to.pins[k].hidden).map(k => to.gpio[k]), free = list => order.filter(n => list.includes(n) && !taken.has(pinOf(n, to)));
  const scarce = (name, n) => !needs.get(name) && Object.entries({ analog, touch }).some(([kind, list]) => list.includes(n) && free(list).length <= signals.filter(s => !place.has(s) && needs.get(s) === kind).length);
  const same = name => means(name) ?? (to.numbered ? from.gpio[name] : undefined), open = n => typeof n === 'number' && !monitor.includes(n) && to.pins[pinOf(n, to)]?.kind === 'gpio';
  const all = from.chipId === to.chipId && signals.every(name => place.has(name) || same(name) === from.gpio[name] && open(same(name)));   // the same chip, and all these pins are there: nothing has to change
  const onlyReads = (name, n) => !needs.get(name) && readOnly.includes(n) && !range(from.chip.readOnly).includes(from.gpio[name]);   // perhaps the sketch writes to it
  for (const name of signals) if (!place.has(name)) { const n = same(name); if (open(n) && (all || fits(name, n) && !scarce(name, n) && !onlyReads(name, n)) && give(name, n)) change(name, n); }
  // The others get a free pin. First those that need a special one, then those at a pin for analog values: nobody knows if a resistor there measures something. Pins with a second job come last.
  const later = [[names.SDA, names.SCL, names.RX], [names.TX, names.SCK, names.MISO, names.MOSI], [...range(`${chip.start} ${chip.boot} ${chip.usb}`), to.rgb?.gpio], readOnly], weight = name => needs.get(name) ? 2 : +was.has(from.gpio[name]);
  const rank = n => later.findLastIndex(l => l.includes(n)), strange = (n, measures) => +(/^A\d/.test(pinOf(n, to)) !== measures);   // a board with pins A0, A1: they are for sensors, and the others for everything else
  const spot = end => { const [id, ...pin] = end.split('.'), p = byId.get(id), q = p && pinsOf({ props: {}, ...p })[pin.join('.')]; return q ? [(+p.x || 0) + q.x, (+p.y || 0) + q.y] : [part.x, part.y]; };
  const far = (pin, [x, y]) => Math.hypot(part.x + to.pins[pin].x - x, part.y + to.pins[pin].y - y);
  for (const name of signals.filter(n => !place.has(n)).sort((a, b) => weight(b) - weight(a))) {
    const all = free(order).filter(n => fits(name, n)), measure = all.filter(n => analog.includes(n)), maybe = weight(name) === 1 && measure.length;
    const target = spot(ends(own + name)[0] || ''), away = n => far(pinOf(n, to), target);   // of two pins that are just as good, the nearer one
    const [n] = (maybe ? measure : all).sort((a, b) => strange(a, !!weight(name)) - strange(b, !!weight(name)) || rank(a) - rank(b) || (weight(name) ? 0 : analog.includes(a) - analog.includes(b)) || away(a) - away(b));
    if (n !== undefined && give(name, n)) change(name, n);
  }
  // Boards have several pins for GND, and some for 3.3 V. Each wire takes the one that is nearest to its other end.
  const power = (name, other) => {
    const was = from.pins[name], all = Object.keys(to.pins).filter(k => to.pins[k].kind === was?.kind), same = all.filter(k => all.length < 2 || k !== 'VIN'), target = spot(other);
    return same.includes(name) && to.pins[name].side === was.side && to.height === from.height ? name : same.sort((a, b) => far(a, target) - far(b, target))[0];
  };
  const moved = [], kept = wires.map(w => {
    if (!isOwn(w.from) && !isOwn(w.to)) return w;
    const next = (end, other) => { if (!isOwn(end)) return end; const name = pinName(end), pin = signals.includes(name) ? place.get(name) : power(name, other); return pin === undefined ? null : own + pin; };
    const { via, ...rest } = w, a = next(w.from, w.to), b = next(w.to, w.from);   // the corners belong to the old places
    if (a && b) { const now = { ...rest, from: a, to: b }; moved.push([now, !!via?.length]); return now; }
    lost.push(w); return null;
  }).filter(Boolean), changed = { ...circuit, parts: list.map(p => p === old ? part : p), wires: kept };
  if (draw) layWires(changed, moved.filter(([w, corners]) => corners || hides(changed, w)).map(([w]) => w));   // a curve stays a curve where nothing is in its way
  return { circuit: changed, write, bus, lost };
}
/** Lines of a sketch that can give a bus other pins, for example Wire.begin(21, 22) or #define TFT_MOSI 23. */
const pinLine = /\b(Wire1?|SPI)\s*\.\s*(begin|setPins)\b|^\s*#\s*define\b|^\s*((static|const|constexpr|volatile)\s+)*(int|byte|uint8_t|gpio_num_t)\s+\w+\s*=|^\s*\w*(I2C|SPI)\w*\s+\w+\s*\(/;
/** Lines that give a pin to a function or to a library. */
const useLine = /\b(pinMode|digital(Read|Write)|analog(Read\w*|Write)|touchRead|attachInterrupt|ledcAttach\w*|tone|noTone|pulseIn\w*|attach|begin|setPins)\s*\(|\w\s*\[[^\]]*\]\s*=|^\s*[A-Z]\w*(<[^>]*>)?\s+\w+\s*\(/;
/** The lines of a sketch that fit one of these patterns, without comments and texts. */
const linesOf = (code, ...patterns) => code.replace(/\/\*[^]*?\*\/|\/\/.*|"(\\.|[^"\\\n])*"/g, '').split('\n').filter(l => patterns.some(p => p.test(l))).join('\n');
const has = (lines, word) => new RegExp(`(?<![\\w.])(GPIO_NUM_)?${word}(?![\\w.])`).test(lines), join = all => all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0];
const instead = pairs => join(pairs.map(([old, now]) => `${now} instead of ${old}`));
/** Another Pin Numbering for the same board: the wires stay, but a number in the sketch means another pin now. was: the board before, now: after it. A name stays right, so this is only about numbers. */
export function numbersInstead(circuit, was, now, code) {
  const board = circuit.parts.find(p => p.type === 'board'), lines = linesOf(code, pinLine, useLine), used = new Set((circuit.wires || []).flatMap(w => [w.from, w.to]).filter(e => e.startsWith(`${board.id}.`)).map(e => e.slice(board.id.length + 1)));
  const write = [...used].filter(name => typeof was.gpio[name] === 'number').map(name => [numberOf(was.gpio[name], was), name, numberOf(was.gpio[name], now)]).filter(([old, , next]) => old >= 0 && old !== next && has(lines, old));
  return write.length ? `Numbers in the sketch mean other pins now. Where a number is a pin, write its name: ${instead(write)}.` : '';
}
/** What somebody must know after it, in one or two sentences, or ''. code: the text of the sketch. */
export function changeInWords({ circuit, write, bus = [], lost }, code = '') {
  const lines = linesOf(code, pinLine);
  write = [...write, ...bus.filter(([old]) => has(lines, old))];
  const label = end => { const [id, ...pin] = end.split('.'), p = circuit.parts.find(q => q.id === id); return p ? `${parts[p.type].label} ${pinsOf({ props: {}, ...p })[pin.join('.')]?.label || pin.join('.')}` : end; };
  const board = circuit.parts.find(p => p.type === 'board'), name = boardOf(board).name;
  return [write.length ? `The ${name} has other pins. In the sketch, write ${instead(write)}.` : '',
    lost.length ? `These wires found no free pin and are gone: ${join([...new Set(lost.map(w => label(w.from.startsWith(`${board.id}.`) ? w.to : w.from)))])}.` : ''].filter(Boolean).join(' ');
}
