// Another board for a circuit that is there already. The wires go to the pins that do the same work on the new board, so nobody has to draw them again.
import { create, parts, pinsOf, sizeOf } from '../index.mjs';
import { hides, layWires, makeRoom } from '../wires.mjs';
import { highOf, range } from './chips.mjs';
import { behind, boardOf, boards, hasRadio, hasWifi, numberOf, pinOf, usbModeOf, usual, wordFor } from './index.mjs';
import { schemesOf } from './schemes.mjs';

/** The work of a pin that belongs to a bus or to a serial port. The libraries take the usual pins of the board for it. */
const works = p => { const k = parts[p.type]; return k.i2c ? { sda: 'SDA', scl: 'SCL' } : k.spi || p.type === 'sd' ? { sck: 'SCK', mosi: 'MOSI', miso: 'MISO', tclk: 'SCK', tdin: 'MOSI', tdo: 'MISO' } : p.type === 'max7219' ? { clk: 'SCK', din: 'MOSI' } : k.uart ? { tx: 'RX', rx: 'TX' } : {}; };
/** The GPIO for it. A board can have better pins than the usual ones, see "better" in ./index.mjs. On boards without a USB serial port, Serial0 is the Serial Monitor. There another port is free. On the first ESP32 everybody uses GPIO 16 and 17. The Uno R3 and the Nano have only one serial port, so there it can be any pin (library SoftwareSerial). */
const gpioFor = (work, b) => b.better?.[work] ?? (!/^[RT]X$/.test(work) || b.usb ? b.names[work] : (b.chipId === 'esp32' ? [16, 17] : b.chip.uart[1])?.[work === 'RX' ? 0 : 1]);

/** These parts are usually read with attachInterrupt(). On a chip where only a few pins can do that, they get those. */
const swift = { encoder: ['clk', 'dt'], infrared: ['out'], vibration: ['do'] };
/** circuit: as in circuit.json, model: the name of the new board, draw: look for new ways for the wires, too (that takes a moment, and only somebody who looks at the circuit needs it). Returns the new circuit; "write": what must change in the sketch, [[old, new], ...]; "bus": the same for the pins of I2C and SPI, which most sketches do not write down; and "lost": wires that found no pin. */
export function changeBoard(circuit, model, draw = false) {
  const list = circuit.parts.some(p => p.type === 'board') ? circuit.parts : [{ id: 'board', type: 'board', x: 0, y: 0 }, ...circuit.parts], old = list.find(p => p.type === 'board'), from = boardOf(old);
  let to = boards.get(model);
  if (!to) throw new Error(`There is no board "${model}". The boards are: ${[...boards.keys()].join(', ')}.`);
  const { model: _, scheme, numbering, position, usb, ...props } = old.props || {}, part = { ...old, props: { ...props, ...(model === usual ? {} : { model }), ...(Object.hasOwn(schemesOf(to), scheme || '') ? { scheme } : {}), ...(position && to.positions ? { position } : {}), ...(usb && usbModeOf(to) ? { usb } : {}) } };
  if (!Object.keys(part.props).length) delete part.props;
  to = boardOf(part);
  const [w0, h0] = sizeOf({ type: 'board', props: old.props }), [w1, h1] = sizeOf(part);
  part.x = Math.round((+old.x || 0) + (w0 - w1) / 2); part.y = Math.round((+old.y || 0) + (h0 - h1) / 2);   // its middle stays where it is
  const byId = new Map(list.map(p => [p.id, p])), own = `${old.id}.`, isOwn = end => end.startsWith(own), pinName = end => { const name = end.slice(own.length), n = from.gpio[name]; return typeof n === 'number' ? from.printed.get(n) : name; };   // of two pins with the same GPIO, the first one stands for both
  // All ends that hang together: a display may get SDA from a sensor, and the sensor gets it from the board.
  const wires = circuit.wires || [], ends = name => { const all = new Set([name, ...from.twins.filter(([first]) => first === name).map(([, twin]) => twin)].map(k => own + k)); for (const e of all) for (const w of wires) if (w.from === e || w.to === e) for (const x of [w.from, w.to]) if (!isOwn(x)) all.add(x); return [...all].filter(e => !isOwn(e)); };
  const used = [...new Set(wires.flatMap(w => [w.from, w.to]).filter(isOwn).map(pinName))], place = new Map(), taken = new Set(), write = [], bus = [], lost = [];
  const give = (name, gpio) => { const pin = gpio === undefined ? undefined : pinOf(gpio, to); if (!pin || taken.has(pin) || to.pins[pin].kind !== 'gpio') return false; taken.add(pin); place.set(name, pin); return true; };
  // The sketch has numbers for a board with the numbers of the GPIOs, and names for the others. "means": what the same words are on the new board. On an Arduino Nano ESP32, 4 is D4 and not GPIO 4.
  const words = name => wordFor(name, from), means = name => { const word = words(name); return /^\d/.test(word) ? behind(+word, to) : to.names[word] ?? (to.numbered ? undefined : to.gpio[word]); };
  const change = (name, gpio, list = write) => { if (means(name) !== gpio) list.push([words(name), wordFor(pinOf(gpio, to), to)]); };
  const signals = used.filter(name => typeof from.gpio[name] === 'number');
  let spi = [];   // SPI.begin() takes all three pins, also when a display needs no MISO. So another part gets them only when nothing else is left
  for (const name of signals) {   // first the buses and the serial port
    const work = ends(name).map(e => { const [id, ...pin] = e.split('.'), p = byId.get(id); return p && works(p)[pin.join('.')]; }).find(w => w && gpioFor(w, from) === from.gpio[name]);
    if (work === 'SCK') spi = ['SCK', 'MISO', 'MOSI'].map(k => gpioFor(k, to));
    if (work && give(name, gpioFor(work, to))) change(name, gpioFor(work, to), /^[RT]X$/.test(work) ? write : bus);
    else if (/^(SCK|MISO|MOSI)$/.test(work) && !pinOf(gpioFor(work, to), to)) place.set(name, undefined);   // the libraries would still take the usual pins, and nobody can reach them on this board
  }
  // A part with an analog value needs a pin that can measure it, and a touch field one that feels a finger. On a board without a USB serial port, two pins belong to the Serial Monitor.
  const { chip, names } = to, analog = range(chip.adc1), touch = range(chip.touch), quick = range(chip.interrupts), was = new Set(range(from.chip.adc1)), readOnly = range(chip.readOnly), stays = n => !from.usb && from.chipId === to.chipId && signals.some(name => from.gpio[name] === n);   // a wire that listens to the Serial Monitor
  const busy = from.name === to.name ? [] : [...(to.usb ? [] : chip.uart[0].filter(n => !stays(n))), ...['red', 'green', 'blue'].map(color => to.trio?.[color]), ...Object.keys(to.uses || {}).map(Number)];   // and not where the board has something of its own
  const needs = new Map(signals.map(name => [name, ends(name).map(e => { const [id, ...pin] = e.split('.'), type = byId.get(id)?.type; return type === 'touch' ? 'touch' : parts[type]?.analog?.includes(pin.join('.')) ? 'analog' : quick.length && swift[type]?.includes(pin.join('.')) ? 'interrupt' : ''; }).find(Boolean) || '']));
  const only = range(chip.onlyAnalog), reads = name => needs.get(name) === 'analog' || range(from.chip.readOnly).includes(from.gpio[name]);   // surely an input
  const fits = (name, n) => !busy.includes(n) && (needs.get(name) !== 'analog' || analog.includes(n)) && (needs.get(name) !== 'touch' || !touch.length || touch.includes(n)) && (needs.get(name) !== 'interrupt' || !free(quick).length || quick.includes(n)) && (reads(name) || !readOnly.includes(n)) && (needs.get(name) === 'analog' || !only.includes(n));
  // Then those that can stay, so that the sketch stays as it is. A name that the new board does not know can at least keep its GPIO, when the new board has the numbers of the GPIOs.
  // But a light must not stay at a pin for analog values when a sensor would find none after it.
  const order = Object.keys(to.pins).filter(k => to.pins[k].kind === 'gpio' && !to.pins[k].hidden).map(k => to.gpio[k]), free = list => order.filter(n => list.includes(n) && !taken.has(pinOf(n, to)));
  const scarce = (name, n) => !needs.get(name) && Object.entries({ analog, touch, interrupt: quick }).some(([kind, list]) => list.includes(n) && free(list).length <= signals.filter(s => !place.has(s) && needs.get(s) === kind).length);
  const same = name => means(name) ?? (to.chip.word && /^D\d+$/.test(name) ? +name.slice(1) : to.numbered ? from.gpio[name] : undefined), open = n => typeof n === 'number' && !busy.includes(n) && to.pins[pinOf(n, to)]?.kind === 'gpio';
  const all = from.chipId === to.chipId && signals.every(name => place.has(name) || same(name) === from.gpio[name] && open(same(name)) && !(spi.includes(same(name)) && !['SCK', 'MISO', 'MOSI'].some(k => from.names[k] === same(name))));   // the same chip, and all these pins are there, and free: nothing has to change
  for (const name of signals) if (!place.has(name)) { const n = same(name); if (open(n) && (all || fits(name, n) && !scarce(name, n) && !spi.includes(n)) && give(name, n)) change(name, n); }
  // The others get a free pin. First those that need a special one, then those at a pin for analog values: nobody knows if a resistor there measures something. Pins with a second job come last.
  const later = [[names.SDA, names.SCL, names.RX], [names.TX, names.SCK, names.MISO, names.MOSI], [...range(`${chip.start ?? ''} ${chip.boot ?? ''} ${chip.usb}`), to.rgb?.gpio], readOnly, spi], weight = name => needs.get(name) ? 2 : +was.has(from.gpio[name]);
  const rank = n => later.findLastIndex(l => l.includes(n)), strange = (n, measures) => +(/^A\d/.test(pinOf(n, to)) !== measures);   // a board with pins A0, A1: they are for sensors, and the others for everything else
  const spot = end => { const [id, ...pin] = end.split('.'), p = byId.get(id), q = p && pinsOf(create(p))[pin.join('.')]; return q ? [(+p.x || 0) + q.x, (+p.y || 0) + q.y] : [part.x, part.y]; };
  const far = (pin, [x, y]) => Math.hypot(part.x + to.pins[pin].x - x, part.y + to.pins[pin].y - y);
  for (const name of signals.filter(n => !place.has(n)).sort((a, b) => weight(b) - weight(a))) {
    const all = free(order).filter(n => fits(name, n)), measure = all.filter(n => analog.includes(n)), maybe = weight(name) === 1 && measure.length;
    const target = spot(ends(name)[0] || ''), away = n => far(pinOf(n, to), target);   // of two pins that are just as good, the nearer one
    const [n] = (maybe ? measure : all).sort((a, b) => strange(a, !!weight(name)) - strange(b, !!weight(name)) || rank(a) - rank(b) || (weight(name) ? 0 : analog.includes(a) - analog.includes(b)) || away(a) - away(b));
    if (n !== undefined && give(name, n)) change(name, n);
  }
  // Boards have several pins for GND, and some for 3.3 V. Each wire takes the one that is nearest to its other end.
  const power = (name, other) => {
    const was = from.pins[name], all = Object.keys(to.pins).filter(k => to.pins[k].kind === was?.kind), same = all.filter(k => all.length < 2 || k !== 'VIN' && k !== 'VSYS' && k !== 'IOREF'), target = spot(other);
    return same.includes(name) && to.pins[name].side === was.side && to.height === from.height ? name : same.sort((a, b) => far(a, target) - far(b, target))[0];
  };
  const moved = [], kept = wires.map(w => {
    if (!isOwn(w.from) && !isOwn(w.to)) return w;
    const next = (end, other) => { if (!isOwn(end)) return end; const name = pinName(end), last = end.slice(own.length), pin = signals.includes(name) ? place.get(name) : power(name, other); return pin === undefined ? null : own + (from.name === to.name && to.gpio[last] === to.gpio[pin] ? last : pin); };
    const { via, ...rest } = w, a = next(w.from, w.to), b = next(w.to, w.from);   // the corners belong to the old places
    if (a && b) { const now = { ...rest, from: a, to: b }; moved.push([now, !!via?.length]); return now; }
    lost.push(w); return null;
  }).filter(Boolean), changed = { ...circuit, parts: list.map(p => p === old ? part : p), wires: kept };
  if (draw) {
    const { again, ...room } = makeRoom(changed, part.id, { x: +old.x || 0, y: +old.y || 0, w: w0, h: h0 }); Object.assign(changed, room);
    layWires(changed, [...moved.filter(([w, corners]) => corners || hides(changed, w)).map(([w]) => w), ...again]);   // a curve stays a curve where nothing is in its way
  }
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
  const label = end => { const [id, ...pin] = end.split('.'), p = circuit.parts.find(q => q.id === id); return p ? `${parts[p.type].label} ${pinsOf(create(p))[pin.join('.')]?.label || pin.join('.')}` : end; };
  const board = circuit.parts.find(p => p.type === 'board'), name = boardOf(board).name;
  const { better } = boardOf(board), silent = better && bus.some(([, now]) => now === String(better.SDA)) && !write.some(([, now]) => now === String(better.SDA));   // the sketch takes the usual pins, and does not say so
  const air = (/^[ \t]*#[ \t]*include[ \t]*[<"](WiFi|HTTPClient|WebServer|ESPAsync|esp_now|ArduinoIoTCloud|ESPmDNS|ArduinoOTA)/m.test(code) ? !hasWifi(boardOf(board)) && 'Wi-Fi' : /^[ \t]*#[ \t]*include[ \t]*[<"](BLE|BluetoothSerial|NimBLE)/m.test(code) && !hasRadio(boardOf(board)) ? 'Bluetooth' : '');
  const { wifi } = boardOf(board), otherWifi = wifi && wifi !== 'WiFi.h' && /^[ \t]*#[ \t]*include[ \t]*[<"](WiFi|HTTPClient|WebServer)\.h/m.test(code);
  // A knob at 3.3 V turns only up to 675 on a board that measures up to 5 V.
  const own = `${board.id}.`, { chip, plus3 } = boardOf(board), weak = highOf(chip) < 4 ? [] : [...new Set((circuit.wires || []).flatMap(w => [[w.from, w.to], [w.to, w.from]]).filter(([a]) => a.startsWith(own) && plus3.includes(a.slice(own.length))).map(([, b]) => circuit.parts.find(p => p.id === b.split('.')[0])).filter(p => /^(potentiometer|joystick)$/.test(p?.type)).map(p => parts[p.type].label))];
  return [air ? `${boardOf(board).wireless ? `The simulator does not have the ${air} of the ${name} yet` : `The ${name} has no ${air}`}, and this sketch needs it. So it cannot run on this board.` : '', otherWifi ? `The library for Wi-Fi is another one on this board: #include <${wifi}>.` : '', write.length ? `The ${name} has other pins. In the sketch, write ${instead(write)}.` : '', silent ? `On this board, write Wire.begin(${better.SDA}, ${better.SCL}); in setup(), before the parts with I2C begin.` : '',
    weak.length ? `analogRead() measures up to ${highOf(chip)} V here. ${join(weak)}: move the wire from 3V3 to 5V, or the number stays under 676.` : '',
    lost.length ? `These wires found no free pin and are gone: ${join([...new Set(lost.map(w => label(w.from.startsWith(`${board.id}.`) ? w.to : w.from)))])}.` : ''].filter(Boolean).join(' ');
}
