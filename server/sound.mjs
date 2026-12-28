// Sound over I2S. The sketch process says at which pins it has sound, and sends what goes out. Here this comes to the amplifiers at these pins, and from there to the page.
// Microphones are different: their sound is made inside of the sketch process, because it needs exact times. Here we only look if all wires are right.
// A part file can have
//   sound: { way: 'out', 'in' or 'pdm-in', pins: { clk, ws, data }, look(p, port, others), play(p, port, data, count) }      see parts/sound.mjs
//   look() returns what is wrong with the settings of the sketch, or ''. others: more parts at the same pins. play() gets left and right, and returns what the speaker does, or null.
// A port: { way, clk, ws, data, rate, bits, sides, shape }. clk, ws, data: GPIOs, or -1. rate: 0 when it is on, but has no clock. bits: clocks for each side. sides: 1 is left, 2 is right, 3 is both
// shape: 'i2s' is the format of Philips. 'left': the data come one clock earlier. 'pulse': WS is only one clock long. 'cut': WS changes too early
import { parts, pinsOf } from '../parts/index.mjs';

const said = { out: 'The sketch sends sound to', 'pdm-out': 'The sketch sends sound to', in: 'The sketch listens for sound at', 'pdm-in': 'The sketch listens for sound at' };
export class Sound {
  constructor(session) { this.s = session; this.ports = new Map(); this.fresh = false; }
  clear() { this.ports.clear(); this.fresh = false; }
  /** "way clk ws data rate bits sides shape", or nothing: this port has stopped. */
  port(id, [way, ...words]) {
    if (!way) this.ports.delete(id); else { const [clk, ws, data, rate, bits, sides] = words.slice(0, 6).map(Number); this.ports.set(id, { way, clk, ws, data, rate, bits, sides, shape: words[6], at: 0, since: Date.now() }); }
    this.fresh = true;
  }
  at(p, role) { const { logic, circuit } = this.s, pin = parts[p.type].sound.pins[role]; return pin ? logic.line(circuit.node.get(`${p.id}.${pin}`)) : undefined; }
  gpio(n) { const { logic, circuit } = this.s; return n < 0 ? NaN : logic.line(circuit.nodeOf(n)); }
  roles(p) { return Object.keys(parts[p.type].sound.pins); }
  fits(p, port) { return parts[p.type].sound.way === port.way && this.roles(p).every(role => this.at(p, role) === this.gpio(port[role])); }

  /** A piece of sound goes out: count steps with left and right, 16 bits each. No hex: silence. The page gets only what can be heard, with its place in time (at: steps since the start). */
  play(id, count, hex) {
    const port = this.ports.get(id), bytes = hex && Buffer.from(hex, 'hex'), data = bytes && Int16Array.from({ length: bytes.length / 2 }, (_, i) => bytes.readInt16LE(2 * i));
    if (!port) return;
    const { at } = port;
    port.at += count;
    for (const p of this.s.circuit.parts) if (parts[p.type].sound?.play && this.fits(p, port)) {
      const out = parts[p.type].sound.play(p, port, data, count);
      if (out) this.s.say('sound', { part: p.id, rate: port.rate, at, data: Buffer.from(Int16Array.from(out, v => v * 32767).buffer).toString('base64') });
    }
  }

  /** Now and then, after a change: does every microphone and every amplifier have the right wires? */
  check() {
    for (const port of this.ports.values()) if (!port.rate && Date.now() - port.since > 500) this.s.hint(`The sketch listens for sound at GPIO ${port.data} (I2S), but its clock stands still, so no numbers come. It has the clock of the sending channel at the same port. Call i2s_channel_enable() for that one, too.`);
    if (!this.fresh) return;
    this.fresh = false;
    const ports = [...this.ports.values()].filter(port => port.data >= 0 && port.rate), all = this.s.circuit.parts.filter(p => parts[p.type].sound);
    for (const port of ports) if (!all.some(p => parts[p.type].sound.way === port.way)) this.s.hint(`${said[port.way]} GPIO ${port.data} (I2S), but ${{ out: 'there is no amplifier. Add the part "Amplifier MAX98357A (I2S)".', in: 'there is no microphone. Add the part "Microphone INMP441 (I2S)".' }[port.way] || 'the circuit has no part for it. It is PDM, another kind of signal than I2S.'}`);
    for (const p of all) {
      const { sound } = parts[p.type], mine = ports.filter(port => port.way === sound.way), port = mine.find(port => this.fits(p, port));
      if (port) { const text = sound.look?.(p, port, all.filter(q => q !== p && this.fits(q, port))); if (text) this.s.hint(text); continue; }
      if (!mine.length) continue;
      const wrong = port => this.roles(p).filter(role => this.at(p, role) !== this.gpio(port[role])), best = mine.reduce((a, b) => wrong(b).length < wrong(a).length ? b : a), list = wrong(best), name = role => pinsOf(p)[sound.pins[role]].label ?? sound.pins[role].toUpperCase(), who = parts[p.type].label.replace(/ \(I2S\)$/, '');
      const [a, b] = list.length > 1 ? list.flatMap(x => list.map(y => [x, y])).find(([x, y]) => x < y && this.at(p, x) === this.gpio(best[y]) && this.at(p, y) === this.gpio(best[x])) || [] : [];
      this.s.hint(a ? `${name(a)} and ${name(b)} of the part "${who}" are swapped. ${name(a)} belongs to GPIO ${best[a]}, ${name(b)} to GPIO ${best[b]}.`
        : `The part "${who}" ${sound.way === 'out' ? 'hears nothing' : 'does not reach the sketch'}. ${list.map(role => best[role] < 0 ? `The sketch names no pin for ${name(role)}.` : `Its pin ${name(role)} must be at GPIO ${best[role]}. The sketch says so.`).join(' ')}`);
    }
  }
}
