// The computer at the USB port of an ESP32-S3. The sketch can be a keyboard, a mouse or a game controller for it. It gets the same reports as a real
// computer (USB HID), and it does with them what a real one does: write a text, move the pointer, play music. Nothing here touches the real computer.
// The lines "h ..." are explained in runtime/src/usbhid.cpp. Every key has a number in the USB standard, for example 4 for A ("HID Usage Tables").

export const screen = { width: 960, height: 540 };
const longest = 4000, shown = 8, dots = 3000;   // letters in the editor, keys in the list, points of the drawing
/** The letters of an American keyboard: number → [without Shift, with Shift] */
const letters = new Map([...[...'abcdefghijklmnopqrstuvwxyz'].map((c, i) => [4 + i, [c, c.toUpperCase()]]), ...[...'1234567890'].map((c, i) => [30 + i, [c, '!@#$%^&*()'[i]]]), [40, ['\n', '\n']], [43, ['\t', '\t']], [44, [' ', ' ']],
  ...[...'-=[]\\'].map((c, i) => [45 + i, [c, '_+{}|'[i]]]), ...[...";'`,./"].map((c, i) => [51 + i, [c, ':"~<>?'[i]]]), [84, ['/', '/']], [85, ['*', '*']], [86, ['-', '-']], [87, ['+', '+']], [88, ['\n', '\n']]]);
/** The number block. Without Num Lock its keys move the cursor. */
const block = new Map([...'1234567890.'].map((c, i) => [89 + i, [c, [77, 81, 78, 80, 0, 79, 74, 82, 75, 73, 76][i]]]));
const names = new Map([[40, 'Enter'], [41, 'Esc'], [42, 'Backspace'], [43, 'Tab'], [44, 'Space'], [57, 'Caps Lock'], ...Array.from({ length: 12 }, (_, i) => [58 + i, `F${i + 1}`]), [70, 'Print Screen'], [71, 'Scroll Lock'], [72, 'Pause'], [73, 'Insert'], [74, 'Home'], [75, 'Page Up'], [76, 'Delete'], [77, 'End'], [78, 'Page Down'],
  [79, '→'], [80, '←'], [81, '↓'], [82, '↑'], [83, 'Num Lock'], [88, 'Enter'], [100, '\\'], [101, 'Menu'], ...Array.from({ length: 12 }, (_, i) => [104 + i, `F${i + 13}`])]);
const modifiers = ['Ctrl', 'Shift', 'Alt', 'GUI', 'Right Ctrl', 'Right Shift', 'Right Alt', 'Right GUI'];   // GUI is the Windows key, or Cmd on a Mac
const media = new Map([[0x30, 'Power'], [0x32, 'Sleep'], [0x6f, 'Brighter'], [0x70, 'Darker'], [0xb2, 'Record'], [0xb3, 'Fast forward'], [0xb4, 'Rewind'], [0xb5, 'Next song'], [0xb6, 'Song before'], [0xb7, 'Stop'], [0xb8, 'Eject'], [0xcd, 'Play / Pause'], [0xe2, 'Mute'], [0xe9, 'Louder'], [0xea, 'Quieter'],
  [0x18a, 'Mail'], [0x192, 'Calculator'], [0x194, 'Files'], [0x221, 'Search'], [0x223, 'Home page'], [0x224, 'Page back'], [0x225, 'Page forward'], [0x227, 'Load the page again'], [0x22a, 'Bookmarks']]);
const locks = { 83: 1, 57: 2, 71: 4 }, power = ['', 'Switch off', 'Sleep', 'Wake up'];
const range = (v, least, most) => Math.min(most, Math.max(least, v)), text = hex => !hex || hex === '-' ? '' : Buffer.from(hex, 'hex').toString();

export class Computer {
  /** session: send(line), mask(text), changed() */
  constructor(session) { this.session = session; this.reset(); }
  /** The board is not connected any more, or it starts again: then nobody holds its keys. What it wrote stays. */
  unplug() { clearTimeout(this.repeat); this.device = null; this.down = []; this.held = 0; if (this.pointer) this.pointer.down = 0; }
  /** Somebody clicked Start: everything is new. */
  reset() {
    this.unplug(); this.used = false; this.text = ''; this.at = 0; this.all = false; this.copied = ''; this.leds = 0; this.keys = [];
    this.pointer = { x: screen.width / 2, y: screen.height / 2, down: 0, wheel: 0, clicks: [0, 0, 0] }; this.ink = []; this.mouse = false; this.volume = 50; this.mute = false; this.plays = false; this.pad = null;
  }
  /** From the sketch. */
  line(line) {
    const [kind, a, b, c, d] = line.split(' ');
    if (kind === '+') { this.device = { name: text(a), maker: text(b), vid: +c, pid: +d }; this.session.changed(); return; }
    const r = Buffer.from(a || '', 'hex');
    this.used = true;
    if (kind === '1' && r.length >= 8) this.keyboard(r[0], [...r.subarray(2, 8)].filter(Boolean));
    else if (kind === '2' && r.length >= 5) this.move(r);
    else if (kind === '3' && r.length >= 11) this.pad = { left: [r.readInt8(0), r.readInt8(1)], right: [r.readInt8(2), r.readInt8(3)], triggers: [r.readInt8(4), r.readInt8(5)], hat: r[6], buttons: Array.from({ length: 32 }, (_, i) => i).filter(i => r.readUInt32LE(7) >>> i & 1) };
    else if (kind === '4' && r.length >= 2) this.extra(r.readUInt16LE(0));
    else if (kind === '5' && r.length >= 1 && r[0]) this.note(power[r[0]] || `System key ${r[0]}`);
    this.session.changed();
  }
  note(name) { this.keys = [...this.keys, name].slice(-shown); }

  // ---------- keys ----------
  keyboard(held, keys) {
    const fresh = keys.filter(k => !this.down.includes(k)), before = this.held;
    this.held = held; this.down = keys;
    // A key that stays down writes again and again, as on every computer. The newest one does it.
    if (fresh.length || !keys.includes(this.again)) clearTimeout(this.repeat);
    for (const k of fresh) { this.press(k, true); this.again = k; this.repeat = setTimeout(() => this.repeats(), 500); }
    if (!keys.length && !fresh.length) for (let i = 0; i < 8; i++) if (held >> i & 1 && !(before >> i & 1)) this.note(modifiers[i]);
  }
  repeats() { if (!this.down.includes(this.again)) return; this.press(this.again, false); this.session.changed(); this.repeat = setTimeout(() => this.repeats(), 40); }
  press(k, first) {
    const { held } = this, shift = !!(held & 0x22), control = !!(held & 0x99), alt = !!(held & 0x44), num = block.get(k);
    if (num) return this.leds & 1 ? this.write(num[0], first) : num[1] ? this.press(num[1], first) : undefined;
    if (locks[k]) { if (first) { this.note(names.get(k)); this.lock(locks[k]); } return; }
    const pair = letters.get(k), capital = k < 30 && shift !== !!(this.leds & 2), letter = pair?.[+(k < 30 ? capital : shift)], name = names.get(k) || pair?.[0].toUpperCase() || `Key ${k}`;
    if (control || alt) {
      if (first) this.note([...modifiers.filter((_, i) => held >> i & 1), name].join(' + '));
      if (alt || held & 0x22) return;
      if (name === 'A') this.all = true;
      else if (name === 'C' || name === 'X') { if (this.all) this.copied = this.text; if (this.all && name === 'X') this.erase(); }
      else if (name === 'V') this.write(this.copied, false);
      return;
    }
    if (letter !== undefined) return this.write(letter, first);
    if (first) this.note(shift ? `Shift + ${name}` : name);
    const line = this.text.lastIndexOf('\n', this.at - 1) + 1, end = (this.text.indexOf('\n', this.at) + 1 || this.text.length + 1) - 1;
    if (k === 42 || k === 76) { if (this.all) return this.erase(); const from = k === 42 ? this.at - 1 : this.at; if (from >= 0) { this.text = this.text.slice(0, from) + this.text.slice(from + 1); this.at = from; } }
    else if (k === 80) this.at = Math.max(0, this.at - 1);
    else if (k === 79) this.at = Math.min(this.text.length, this.at + 1);
    else if (k === 74) this.at = line;
    else if (k === 77) this.at = end;
    else if (k === 82 && line > 0) { const above = this.text.lastIndexOf('\n', line - 2) + 1; this.at = Math.min(above + this.at - line, line - 1); }
    else if (k === 81 && end < this.text.length) { const next = this.text.indexOf('\n', end + 1); this.at = Math.min(end + 1 + this.at - line, next < 0 ? this.text.length : next); }
    else return;
    this.all = false;
  }
  erase() { this.text = ''; this.at = 0; this.all = false; }
  write(words, first) {
    if (this.all) this.erase();
    if (this.text.length + words.length > longest) { const cut = Math.min(this.at, this.text.length + words.length - longest); this.text = this.text.slice(cut); this.at -= cut; }
    this.text = this.text.slice(0, this.at) + words + this.text.slice(this.at); this.at += words.length;
    if (first && this.down.at(-1) !== 44 && names.has(this.down.at(-1))) this.note(names.get(this.down.at(-1)));
  }
  /** Caps Lock belongs to the computer and not to the keyboard: it tells all its keyboards which lights are on. */
  lock(bit) { this.leds ^= bit; if (this.device) this.session.send(`h ${this.leds}`); }

  // ---------- mouse, and the keys for music ----------
  move(r) {
    const p = this.pointer, far = r.length >= 7, was = p.down, x = far ? r.readInt16LE(1) / 32767 * screen.width : p.x + r.readInt8(1), y = far ? r.readInt16LE(3) / 32767 * screen.height : p.y + r.readInt8(2), wheel = r.readInt8(far ? 5 : 3);
    this.mouse = true; p.down = r[0]; p.x = range(Math.round(x), 0, screen.width - 1); p.y = range(Math.round(y), 0, screen.height - 1); p.wheel += wheel;
    for (let i = 0; i < 3; i++) if (r[0] >> i & 1 && !(was >> i & 1)) p.clicks[i]++;
    if (p.down & 1) { if (!(was & 1)) this.ink.push([]); this.ink.at(-1)?.push(p.x, p.y); while (this.ink.flat().length > dots * 2) this.ink.shift(); }   // the left button draws
  }
  extra(key) {
    if (!key) return;
    this.note(media.get(key) || `Extra key 0x${key.toString(16)}`);
    if (key === 0xe9 || key === 0xea) { this.volume = range(this.volume + (key === 0xe9 ? 2 : -2), 0, 100); this.mute = false; }
    else if (key === 0xe2) this.mute = !this.mute;
    else if (key === 0xcd) this.plays = !this.plays;
    else if (key === 0xb7) this.plays = false;
  }

  /** From the page. */
  do({ what, key }) {
    if (what === 'lock' && { caps: 2, num: 1, scroll: 4 }[key]) this.lock({ caps: 2, num: 1, scroll: 4 }[key]);
    else if (what === 'clear') { this.erase(); this.keys = []; this.ink = []; }
    this.session.changed();
  }
  get view() {
    if (!this.device && !this.used) return { device: null };
    const { x, y, down, wheel, clicks } = this.pointer, held = [...modifiers.filter((_, i) => this.held >> i & 1), ...this.down.map(k => names.get(k) || letters.get(k)?.[0].toUpperCase() || block.get(k)?.[0] || `Key ${k}`)];
    return { device: this.device, text: this.session.mask(this.text), at: this.at, all: this.all, keys: this.keys, held, lights: { num: !!(this.leds & 1), caps: !!(this.leds & 2), scroll: !!(this.leds & 4) },
      pointer: this.mouse ? { x, y, wheel, clicks, down: ['left', 'right', 'middle', 'back', 'forward'].filter((_, i) => down >> i & 1) } : null, ink: this.ink.map(s => s.join(' ')), volume: this.volume, mute: this.mute, plays: this.plays, pad: this.pad };
  }
}
