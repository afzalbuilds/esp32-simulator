// Keys live in secrets/arduino_secrets.h, or in secrets/<project>.h for a second board.
// They go into the compiler and nowhere else: every text for the page is masked first.
import { existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { home, root } from './build.mjs';

const folder = join(home, 'secrets');
export async function prepareSecrets() {
  await mkdir(folder, { recursive: true });
  const file = join(folder, 'arduino_secrets.h');
  if (!existsSync(file)) { await copyFile(join(root, 'secrets.example.h'), file); await chmod(file, 0o600); }
}

/** What the compiler makes of the letters between two quotes: \" is a quote, \n a new line. */
const plain = s => Buffer.from(Buffer.from(s).toString('latin1').replace(/\\(?:x([\da-f]+)|([0-7]{1,3})|\r?\n|([^]))/gi, (_, hex, octal, one) => hex ? String.fromCharCode(parseInt(hex, 16) & 255) : octal ? String.fromCharCode(parseInt(octal, 8) & 255) : one ? { n: '\n', r: '\r', t: '\t' }[one] ?? one : ''), 'latin1').toString();
/** All strings of a file, in quotes or as R"(...)". One without its second quote ends with the line. */
const strings = text => [...text.matchAll(/\/\/[^\n]*|\/\*[^]*?\*\/|^[ \t]*#[ \t]*include[^\n]*|R"([^\s()\\]*)\(([^]*?)\)\1"|"((?:[^"\\\n]|\\[^])*)"?/gm)].flatMap(m => m[2] !== undefined ? [{ code: m[2], value: m[2] }] : m[3] !== undefined ? [{ code: m[3], value: plain(m[3]) }] : []);
/** The lines with #define: { name, value }, and "open" when somebody forgot the quotes. */
const defines = text => [...text.matchAll(/^[ \t]*#[ \t]*define[ \t]+(\w+)[ \t]+((?:\\\r?\n|[^\n])*)/gm)].map(([, name, rest]) => /^\s*"/.test(rest) ? { name, value: strings(rest).map(s => s.value).join('') } : { name, value: rest.replace(/\s*\/\/.*/, '').trim(), all: rest.trim(), open: true });
/** Without the quotes, the compiler takes a key apart, and an error names one part of it: for 2019Rain!Tree it can be Rain or Tree. */
const wordsOf = value => /["(]/.test(value) || /^(?:[-+]?[\d.]+|0x[\da-f]+)\w{0,3}$/i.test(value) ? [] : [...value.matchAll(/(?<!\w)\w+/g)].flatMap(([w]) => [w, ...[...w.matchAll(/(?<=\d)(?=([a-z_]\w*))/gi)].map(m => m[1])]).filter(w => w.length > 3 && !/^(?:\d+|true|false|null|nullptr|high|low)$/i.test(w));

/** The keys of a project. all: also hide the keys of all other projects, for AI agents. placeholders: the empty form in place of the keys, only for tests. */
export async function loadSecrets(project, { all = false, placeholders = false } = {}) {
  const own = join(folder, `${String(project).replace(/[^\w-]/g, '')}.h`), example = join(root, 'secrets.example.h'), file = placeholders ? example : existsSync(own) ? own : join(folder, 'arduino_secrets.h');
  const read = f => readFile(f, 'utf8').catch(() => ''), text = await read(file), found = defines(text), names = found.map(s => s.name);
  const others = all ? await Promise.all((await readdir(folder).catch(() => [])).filter(f => f.endsWith('.h')).map(f => read(join(folder, f)))) : [];
  // The start values of the example file are not secret. Hiding them would only confuse.
  const known = new Set(strings(await read(example)).map(s => s.value));
  // A certificate has many lines, and the sketch can show them one by one. Without quotes it is a mistake or a number, so only long ones count.
  const lines = (least, all) => all.flatMap(v => v.split(/\r?\n/)).map(v => v.trim()).filter(v => v.length >= least && !known.has(v));
  const keysIn = t => { const list = defines(t), of = list.map(s => s.name); return [...lines(4, [...strings(t).flatMap(s => [s.code, s.value]), ...list.filter(s => !s.open).map(s => s.value)]), ...lines(8, list.filter(s => s.open && !of.includes(s.value)).flatMap(s => [s.value, s.all]))]; };
  const hidden = [...new Set([text, ...others].flatMap(keysIn))].sort((a, b) => b.length - a.length);
  const bytes = hidden.map(v => Buffer.from(v));
  const mask = s => hidden.reduce((t, v) => t.split(v).join('••••••••'), String(s));
  const parts = [...new Set(lines(4, [text, ...others].flatMap(t => defines(t).filter(s => s.open).flatMap(s => wordsOf(s.value)))))].filter(w => !names.includes(w)).sort((a, b) => b.length - a.length);
  /**
   * How much of a text can go out before the rest of it is here. The end can be the start of a key, and no key may be cut in two: one key can
   * have another one inside, for example the name of the network. text and keys: both are strings, or both are bytes.
   */
  const whole = (text, keys) => {
    let cut = text.length;
    for (const key of keys) for (let n = Math.min(key.length - 1, text.length); n > text.length - cut; n--) if (text[text.length - n] === key[0] && !key.indexOf(text.slice(text.length - n))) cut = text.length - n;
    for (let again = true; again;) { again = false; for (const key of keys) for (let at = text.indexOf(key); at >= 0 && at < cut; at = text.indexOf(key, at + 1)) if (at + key.length > cut) { cut = at; again = true; } }
    return cut;
  };
  /** For files, and for web pages that the sketch makes: stars in place of the key. The length stays the same. */
  const cover = data => { for (const key of bytes) for (let at = data.indexOf(key); at >= 0; at = data.indexOf(key, at)) data.fill('*', at, at + key.length); return data; };
  return {
    cover, mask, names,
    /** For the compiler: it also names the parts of a key that has no quotes. In other texts these can be usual words. */
    maskErrors: s => parts.reduce((t, w) => t.replace(new RegExp(`(?<![a-z_])${w}(?!\\w)`, 'gi'), '••••••••'), mask(s)),
    /** For text that comes in pieces. Letters that may be the start of a key wait for the rest. "end": nothing more belongs to this text. */
    pieces(show) {
      let held = '', timer;
      return (piece, end = false) => {
        clearTimeout(timer);
        const all = held + piece, cut = end ? all.length : whole(all, hidden);
        held = all.slice(cut);
        if (held) timer = setTimeout(() => { const t = held; held = ''; show(t.length < 4 ? t : '••••'); }, 1000);
        if (cut) show(mask(all.slice(0, cut)));
      };
    },
    /** The same for a stream. The end of a piece can be the start of a key, so it waits a moment for the next piece. */
    coverStream() {
      let held = Buffer.alloc(0), timer;
      return new Transform({
        transform(piece, _, done) {
          clearTimeout(timer);
          const all = Buffer.concat([held, piece]), cut = whole(all, bytes);
          held = all.subarray(cut);
          if (held.length) timer = setTimeout(() => { this.push(cover(held)); held = Buffer.alloc(0); }, 30);
          if (cut) this.push(cover(all.subarray(0, cut)));
          done();
        },
        flush(done) { clearTimeout(timer); if (held.length) this.push(cover(held)); done(); }
      });
    },
    text, file: file.slice(home.length + 1),
    page: `// Your keys are in the file ${file.slice(home.length + 1)}\n// Change them there. This page shows only dots.\n\n${found.map(s => { const shown = !s.value || known.has(s.value) ? s.value : '••••••••'; return `#define ${s.name.padEnd(22)} ${s.open ? shown : `"${shown}"`}`; }).join('\n')}\n`,
    ready: found.some(s => /DEVICE_KEY/.test(s.name) && hidden.includes(s.value))
  };
}
