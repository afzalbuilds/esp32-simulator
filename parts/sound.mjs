import { moveSlider, pads, power, press, row, SENSORS, set, slider, text, weak } from './shared.mjs';
// Sound over I2S: an amplifier with its speaker, and microphones. What they have in "sound" is for server/sound.mjs, which knows at which pins the sketch has sound.

/** The tone in a piece of sound: hertz, or 0 when there is no clear tone. It takes the moments when the line comes up through its middle, and all steps between them must be equally long. */
export function pitch(wave, rate) {
  const middle = wave.reduce((sum, v) => sum + v, 0) / (wave.length || 1), top = wave.reduce((most, v) => Math.max(most, Math.abs(v - middle)), 0), ups = [];
  if (top < 0.002) return 0;
  for (let i = 1, below = false, up = 0; i < wave.length; i++) {
    const a = wave[i - 1] - middle, b = wave[i] - middle;
    if (a < 0 && b >= 0) up = i - b / (b - a);
    if (b < -top * 0.3) below = true; else if (below && b > top * 0.3) { below = false; ups.push(up); }
  }
  if (ups.length < 4) return 0;
  const step = (ups.at(-1) - ups[0]) / (ups.length - 1);
  return ups.every((at, i) => !i || Math.abs(at - ups[i - 1] - step) < 1 + step * 0.1) ? rate / step : 0;
}

/** Both parts want the format of Philips. shape: see server/sound.mjs. early: what happens when the numbers come one clock too early. */
const philips = 'Use the format of Philips: I2S_COMM_FORMAT_STAND_I2S, or I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG.';
const wrongShape = ({ shape }, who, early) => shape === 'left' ? `The numbers of the sketch and of the ${who} are one clock apart, because the format is MSB. ${early} ${philips}` : shape === 'pulse' ? `The sketch uses the format PCM, where WS is only one clock long. The ${who} cannot find the two sides then. ${philips}` : shape === 'cut' ? `WS changes too early, so the ${who} cannot find the two sides. The field ws_width must be as big as the bits of one side. With driver/i2s.h, do not set bits_per_chan.` : '';

/** The amplifier MAX98357A on the usual small board. From its data sheet: the pin SD switches it off (LOW), or says which side it plays, and GAIN how loud. On the board, SD has 1 MΩ to VIN,
 *  so without a wire it plays the middle of both sides. A sound with the highest numbers gives 1.8 V at the speaker, and that times the gain. More than VIN is not possible. */
const gains = [[0.1, 12], [0.42, 15], [0.58, 9], [0.9, 3], [9, 6]], rates = [[7600, 8400], [15200, 16800], [30400, 50400], [83800, 100800]];
const socket = row({ lrc: 'LRC', bclk: 'BCLK', din: 'DIN', gain: 'GAIN', sd: 'SD', gnd: 'GND', vin: 'VIN' }, 'bottom', 24, 274, 40);
export const max98357a = {
  type: 'max98357a', label: 'Amplifier MAX98357A (I2S)', group: 'Lights and sound', size: [288, 282], pins: socket, analog: ['sd', 'gain'],
  solve(c, p) { c.resistor('vin', 'gnd', p.mem.loud ? 60 : 2000); c.resistor('sd', 'vin', 1e6); c.resistor('sd', 'gnd', 1e5); c.resistor('gain', 'vin', 1e5); c.resistor('gain', 'gnd', 1e5); },
  after(c, p) { const changed = power(c, p, 2.5, 'vin', 'gnd'), share = c.volts('gain', 'gnd') / (p.mem.volts || 1); p.mem.sd = c.volts('sd', 'gnd'); p.mem.gain = gains.find(([most]) => share < most)?.[1] ?? 9; return changed; },
  sound: {
    way: 'out', pins: { clk: 'bclk', ws: 'lrc', data: 'din' },
    /** What is wrong with the numbers of the sketch, or ''. */
    look: (p, { rate, bits, shape }) => wrongShape({ shape }, 'amplifier', 'It is twice as loud, and loud sounds break.') || (bits < 16 ? `The amplifier needs 16, 24 or 32 bits for each side. The sketch sends ${bits}.` : !rates.some(([a, b]) => rate >= a && rate <= b) ? `The amplifier is not made for ${rate} numbers in a second. Take 8000, 16000, 32000, 44100 or 48000.` : ''),
    /** data: left and right, one after the other, or null for silence. Returns what the speaker does: numbers from -1 to 1, or null. */
    play(p, { rate, bits }, data, count) {
      const m = p.mem, side = m.sd < 0.16 ? null : m.sd < 0.77 ? [0.5, 0.5] : m.sd < 1.4 ? [0, 1] : [1, 0], s = m.heard ||= { wave: [], rate, until: 0 }, volts = 1.8 * 10 ** (m.gain / 20) / 32768;
      if (!m.on || !side || bits < 16) return null;
      const out = new Float32Array(count);
      let top = 0;
      if (data) for (let i = 0; i < count; i++) { const v = (data[2 * i] * side[0] + data[2 * i + 1] * side[1]) * volts; top = Math.max(top, Math.abs(v)); out[i] = Math.max(-m.volts, Math.min(m.volts, v)) / 6; }
      if (s.rate !== rate) { s.wave = []; s.rate = rate; }
      s.wave.push(...out); s.wave.splice(0, s.wave.length - Math.ceil(rate / 10));
      s.rough = top > m.volts * 1.15 ? 40 : Math.max(0, (s.rough || 0) - 1);
      s.until = Date.now() + 200;
      return data && top ? out : null;
    }
  },
  /** 20 times in a second: how loud it is, and which tone. */
  tick(p, api) {
    const s = p.mem.heard, now = s && Date.now() < s.until ? s : { wave: [] }, top = now.wave.reduce((most, v) => Math.max(most, Math.abs(v)), 0), loud = Math.round(top * 600 / (p.mem.volts || 5)), tone = loud ? Math.round(pitch(now.wave, now.rate)) : 0;
    if (loud === (p.mem.loud || 0) && tone === (p.mem.tone || 0) && !!now.rough === !!p.mem.rough) return;
    p.mem.loud = loud; p.mem.tone = tone; p.mem.rough = !!now.rough; api.show();
  },
  measure: () => ({}),
  view: (m, p) => ({ off: !p.mem.on, on: !!p.mem.loud, loud: p.mem.loud || 0, tone: p.mem.tone || 0,
    warn: weak(p, 2.5, 'The amplifier needs 2.5 V or more.') || (p.mem.on && p.mem.sd < 0.16 ? 'The pin SD is LOW, so the amplifier is off.' : p.mem.rough ? 'The sound is too loud for the amplifier, so its top is cut off and it sounds rough. Send smaller numbers.' : '') }),
  draw: () => `<path d="M120 152v26" stroke="#b3261e" stroke-width="4"/><path d="M168 152v26" stroke="#15191b" stroke-width="4"/><circle cx="144" cy="80" r="74" fill="#2b3135"/><circle cx="144" cy="80" r="62" fill="#3a4247"/><circle cx="144" cy="80" r="52" fill="none" stroke="#22282b" stroke-width="5"/><circle cx="144" cy="80" r="30" fill="#22282b"/>
    <g data-id="waves" class="waves"><path d="M230 44a52 52 0 0 1 0 72M58 44a52 52 0 0 0 0 72"/></g>${text(144, 86, '', { class: 'part-text light strong', id: 'state' })}
    <rect x="4" y="188" width="280" height="91" rx="8" fill="#1f5f9e"/><rect x="102" y="170" width="84" height="32" rx="4" fill="#2f8f5b"/><circle cx="120" cy="186" r="8" fill="#cfd6d8"/><circle cx="168" cy="186" r="8" fill="#cfd6d8"/>${text(88, 212, '+', { class: 'part-text light strong' })}${text(200, 212, '−', { class: 'part-text light strong' })}
    ${text(144, 232, 'MAX98357A', { class: 'part-text light strong' })}${pads(socket)}`,
  update(root, p) { root.querySelector('[data-id=waves]').classList.toggle('on', !!p.view.on); set(root, 'state', !p.view.on ? 'quiet' : p.view.tone ? `${p.view.tone} Hz` : 'sound'); }
};

// ---------- microphones ----------
const near = db => db < 45 ? 'a quiet room' : db < 58 ? 'quiet words' : db < 75 ? 'somebody talks' : db < 95 ? 'loud music' : 'very loud';
/** What reaches a microphone: how loud, which tone, and a clap. */
const around = (x, y) => `${text(x, y + 14, 'Sound', { anchor: 'start' })}${text(x + 176, y + 14, '', { anchor: 'end', class: 'part-text strong', id: 'db' })}${slider('db', { min: 30, max: 120, x: x + 10, y: y + 32, w: 156, label: 'How loud the sound is, in decibels' })}${text(x + 176, y + 60, '', { anchor: 'end', class: 'part-text small', id: 'near' })}
  ${text(x, y + 88, 'Tone', { anchor: 'start' })}${text(x + 176, y + 88, '', { anchor: 'end', class: 'part-text strong', id: 'hz' })}${slider('hz', { min: 100, max: 4000, step: 20, x: x + 10, y: y + 106, w: 156, label: 'Which tone it is, in hertz' })}
  ${press({ pulse: 'clap' }, 'Clap your hands', `<rect x="${x + 48}" y="${y + 126}" width="80" height="34" rx="17" class="pill" data-id="clap"/>${text(x + 88, y + 148, 'Clap', { class: 'part-text strong' })}`)}`;
const microphone = {
  input: { db: 40, hz: 440, clap: false }, measure: () => ({}),
  onInput(p, key, api) { if (key === 'clap' && p.input.clap) { p.mem.claps = (p.mem.claps || 0) + 1; api.changed(); } },
  update(root, p) { moveSlider(root, 'db', p.input.db); moveSlider(root, 'hz', p.input.hz); set(root, 'db', `${p.input.db} dB`); set(root, 'near', near(p.input.db)); set(root, 'hz', `${p.input.hz} Hz`); root.querySelector('[data-id=clap]').classList.toggle('on', !!p.input.clap); }
};
/** For the sketch process: the pins, and what the microphone hears there. side: 1 is right. offset: its numbers do not have their middle at 0. */
const heard = (c, p, data, clk, ws, more) => [data, clk].every(pin => c.gpio(pin).length) ? [{ kind: 'microphone', data: c.gpio(data)[0], clk: c.gpio(clk)[0], ws: ws ? c.gpio(ws)[0] ?? -1 : -1, db: p.input.db, hz: p.input.hz, claps: p.mem.claps || 0, ...more }] : [];

/** The INMP441. From its data sheet: 94 dB give a sound with its top at -26 dB of the highest number, 120 dB are the end. It always wants 64 clocks for a step, and speaks in one half of them. */
const ends = { ...row({ sck: 'SCK', ws: 'WS', lr: 'L/R' }, 'top', 50, 8, 34), ...row({ sd: 'SD', vdd: 'VDD', gnd: 'GND' }, 'bottom', 50, 168, 34) };
export const inmp441 = {
  ...microphone, type: 'inmp441', label: 'Microphone INMP441 (I2S)', group: SENSORS.more, size: [370, 176], pins: ends,
  solve(c) { c.resistor('vdd', 'gnd', 2400); },
  after(c, p) { const changed = power(c, p, 1.6, 'vdd', 'gnd'); p.mem.high = p.mem.volts > 3.9; p.mem.open = c.floating('lr'); p.mem.right = !p.mem.open && c.volts('lr', 'gnd') > 1.6; return changed; },
  device: (c, p) => p.mem.on && !p.mem.high ? heard(c, p, 'sd', 'sck', 'ws', { side: +p.mem.right, pdm: 0, offset: 0 }) : [],
  sound: {
    way: 'in', pins: { clk: 'sck', ws: 'ws', data: 'sd' },
    look(p, { bits, sides, shape }, others) {   // two microphones can have the same wires, when one of them is the left one
      const sideOf = q => q.mem.open ? 0 : q.mem.right ? 2 : 1, side = sideOf(p), [here, there, pin] = side === 2 ? ['right', 'left', 'GND'] : ['left', 'right', '3V3'], format = wrongShape({ shape }, 'microphone', 'The sketch gets wrong numbers.');
      if (format) return format;
      if (side && others.some(q => sideOf(q) === side)) return `Two microphones speak on the ${here} side of the same wire, so the sketch gets wrong numbers. Connect L/R of one of them with ${pin}.`;
      if (side && ![p, ...others].some(q => sideOf(q) & sides)) return `The microphone speaks on the ${here} side, because its pin L/R is ${side === 2 ? 'HIGH' : 'LOW'}. But the sketch listens to the ${there} side and gets only zeros. Connect L/R with ${pin}.`;
      return bits < 32 ? `The data sheet of the INMP441 wants 32 bits for each side, and the sketch uses ${bits}. Not every real microphone works then. Take 32 bits.` : '';
    }
  },
  view: (m, p) => ({ off: !p.mem.on, warn: p.mem.high ? 'This microphone needs 3.3 V. With 5 V it breaks.' : weak(p, 1.6, 'The microphone needs 3.3 V.') || (p.mem.on && p.mem.open ? 'Connect L/R with GND (left side) or with 3V3 (right side).' : '') }),
  draw: () => `<circle cx="84" cy="88" r="80" fill="#1f5f9e"/>${pads(ends)}<circle cx="84" cy="76" r="13" fill="#d8b04a"/><circle cx="84" cy="76" r="5" fill="#15191b"/>${text(84, 112, 'INMP441', { class: 'part-text light strong' })}${around(182, 4)}`
};
/** The microphone on the second board of the XIAO ESP32S3 Sense. It sends single bits (PDM), and the chip makes numbers out of them. Their middle is 4 % away from 0. */
export const pdmMicrophone = {
  ...microphone, type: 'pdm-microphone', label: 'Microphone of the board', group: null, size: [190, 166], pins: Object.fromEntries('clk data'.split(' ').map(name => [name, { x: 0, y: 0, hidden: true }])),
  onInput: microphone.onInput, sound: { way: 'pdm-in', pins: { clk: 'clk', data: 'data' } },
  device: (c, p) => heard(c, p, 'data', 'clk', null, { side: 0, pdm: 1, offset: 0.04 }),
  view: () => ({}), draw: () => around(0, 0)   // over the board
};
