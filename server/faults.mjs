// Faults on purpose: things that go wrong in real life, so that a sketch can show what it does then. docs/TESTING.md has the list.
// The steps "break" and "repair" of a test use them, AI agents too, and so do the settings of a part in the page.
import { inputsOf } from './inputs.mjs';

/** What can break, and how. The first way is the usual one. */
export const ways = {
  part: { silent: 'gives no answer', loose: 'has a loose contact', stuck: 'its values do not change any more', noisy: 'its values jump' },
  wifi: { off: 'the router is gone', drops: 'the router goes away again and again', 'no internet': 'the router has no internet', slow: 'answers from the internet come late' },
  power: { dip: 'the voltage falls for a moment, and the board restarts', low: 'the voltage stays too low, as with an empty battery' }
};
const list = o => Object.keys(o).join(', ') || 'none';
/** "by" says how much. Every way that knows it has a usual value and limits. */
const amounts = { slow: { usual: 2000, min: 1, max: 60000, unit: 'milliseconds' }, low: { usual: 2.8, min: 2.5, max: 3.3, unit: 'volts' }, noisy: { min: 0, max: 1e6, unit: 'of the value' } };
// Milliseconds: gone, there, gone, there … Always the same, so that a test that passed once passes again.
const contact = [500, 1200, 300, 700, 900, 1700], router = [2000, 5000];
function swing(times, set) { let n = 0, timer; const next = () => { const gone = n % 2 === 0; timer = setTimeout(next, times[n++ % times.length]); set(gone); }; next(); return () => clearTimeout(timer); }

/** The faults of one board. session.mjs asks here what is broken. */
export class Faults {
  constructor(session) { this.s = session; this.now = new Map(); }
  /** { dht1: 'silent', wifi: 'drops' } */
  get list() { return Object.fromEntries([...this.now].map(([what, f]) => [what, f.how])); }
  /** How late the answers of the internet are, in milliseconds. */
  get late() { const f = this.now.get('wifi'); return f?.how === 'slow' ? f.by : 0; }

  async break(what, how, by) {
    const { s } = this, p = s.circuit.byId.get(what), kind = p ? 'part' : ['wifi', 'power'].includes(what) ? what : '';
    if (!kind) throw new Error(`there is no part "${what}". What can break: wifi, power, ${s.circuit.parts.filter(p => p.type !== 'board').map(p => p.id).join(', ')}`);
    if (p?.type === 'board') throw new Error('the board itself cannot break. Use "power" or "wifi"');
    how ??= Object.keys(ways[kind])[0];
    if (!Object.hasOwn(ways[kind], how)) throw new Error(`${what} cannot break like this: "${how}". The ways are: ${list(ways[kind])}`);
    const limits = amounts[how];
    if (by !== undefined && !limits) throw new Error(`"${how}" needs no "by"`);
    if (by !== undefined && !(typeof by === 'number' && by >= limits.min && by <= limits.max)) throw new Error(`"by" of "${how}" is a number from ${limits.min} to ${limits.max} (${limits.unit})`);
    by ??= limits?.usual;
    const inputs = p ? inputsOf(p.type, p.props) : {}, sliders = Object.entries(inputs).filter(([, i]) => i.max !== undefined);
    if (how === 'stuck' && !Object.keys(p.input).length) throw new Error(`${what} has no value that can get stuck`);
    if (how === 'noisy' && !sliders.length) throw new Error(`${what} has no number that can jump`);
    if (how === 'dip') return s.dip();   // over at once: nothing to repair
    this.end(what);
    const f = { how, by, part: !!p, gone: false }, was = { on: s.router.on, internet: s.router.internet };
    this.now.set(what, f);
    if (how === 'silent') { this.lose(what, true); f.end = () => this.lose(what, false); }
    if (how === 'loose') { const stop = f.stop = swing(contact, gone => this.lose(what, gone)); f.end = () => { stop(); this.lose(what, false); }; }
    if (how === 'stuck' || how === 'noisy') {
      f.input = { ...p.input };
      f.end = () => { clearInterval(f.timer); const p = s.circuit.byId.get(what); if (p?.hand) { p.input = p.hand; p.hand = null; } s.changed(); };
      this.hide(p, f);
      let seed = 1;
      const jump = () => {
        const p = s.circuit.byId.get(what);
        if (!p?.hand) return;
        Object.assign(f.input, p.hand);
        for (const [k, { min, max }] of sliders) { seed = seed * 16807 % 2147483647; f.input[k] = +Math.min(max, Math.max(min, p.hand[k] + (seed / 1073741823.5 - 1) * (by ?? (max - min) / 20))).toFixed(2); }
        s.changed();
      };
      if (how === 'noisy') { jump(); f.timer = setInterval(jump, 100); f.stop = () => clearInterval(f.timer); }
    }
    if (how === 'off' || how === 'no internet') { s.setRouter(how === 'off' ? { on: false } : { internet: false }); f.end = () => s.setRouter(was); }
    if (how === 'drops') { const stop = f.stop = swing(router, gone => s.setRouter({ on: !gone })); f.end = () => { stop(); s.setRouter(was); }; }
    if (how === 'low') { s.circuit.board.volts = by; s.changed(); f.end = () => { s.circuit.board.volts = undefined; s.changed(); }; }
    s.show();
  }
  /** what: a part, "wifi", "power" or "all" */
  repair(what = 'all') {
    if (what !== 'all' && !this.now.has(what)) throw new Error(`${what} is not broken. Broken: ${[...this.now.keys()].join(', ') || 'nothing'}`);
    for (const one of what === 'all' ? [...this.now.keys()] : [what]) this.end(one);
  }
  end(what) { const f = this.now.get(what); if (!f) return; this.now.delete(what); f.end?.(); this.s.show(); }
  /** A part gives no answer: for the circuit it is as if nothing led to it. */
  lose(id, gone) {
    const { circuit } = this.s, p = circuit.byId.get(id), f = this.now.get(id);
    if (f) f.gone = gone;
    if (!p || !!p.dead === gone) return;
    p.dead = gone; circuit.setWires(circuit.wires); this.s.connectLogic(); this.s.solve();
  }
  /** The part sees its own values, and no longer what the hand sets. */
  hide(p, f) { p.hand = p.input; p.input = f.input; }
  /** The circuit was changed in the page: its parts are new, but still broken. */
  carry() {
    const { circuit } = this.s;
    for (const [id, f] of [...this.now]) {
      if (f.how === 'low') circuit.board.volts = f.by;
      if (!f.part) continue;
      const p = circuit.byId.get(id);
      if (!p) { f.stop?.(); this.now.delete(id); } else if (f.input) this.hide(p, f); else p.dead = f.gone;
    }
    if (circuit.parts.some(p => p.dead)) circuit.setWires(circuit.wires);
  }
  close() { for (const f of this.now.values()) f.stop?.(); this.now.clear(); }
}
