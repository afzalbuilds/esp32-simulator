// Keys live in secrets/arduino_secrets.h, or in secrets/<project>.h for a second board.
// They go into the compiler and nowhere else: every text for the page is masked first.
import { existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { root } from './build.mjs';

const folder = join(root, 'secrets');
export async function prepareSecrets() {
  await mkdir(folder, { recursive: true });
  const file = join(folder, 'arduino_secrets.h');
  if (!existsSync(file)) { await copyFile(join(root, 'secrets.example.h'), file); await chmod(file, 0o600); }
}
export async function loadSecrets(project) {
  const own = join(folder, `${String(project).replace(/[^\w-]/g, '')}.h`), file = existsSync(own) ? own : join(folder, 'arduino_secrets.h');
  const text = await readFile(file, 'utf8').catch(() => ''), found = [...text.matchAll(/^\s*#define\s+(\w+)\s+"((?:[^"\\]|\\.)*)"/gm)].map(m => ({ name: m[1], value: m[2] }));
  const example = await readFile(join(root, 'secrets.example.h'), 'utf8').catch(() => '');
  // The start values of the example file are not secret. Hiding them would only confuse.
  const hidden = found.filter(s => s.value.length >= 4 && !example.includes(`"${s.value}"`)).map(s => s.value).sort((a, b) => b.length - a.length);
  return {
    text, file: file.slice(root.length + 1),
    mask: s => hidden.reduce((t, v) => t.split(v).join('••••••••'), String(s)),
    /** How many letters at the end of the text could be the beginning of a key. */
    openEnd: s => { for (let n = Math.min(s.length, (hidden[0] || '').length); n > 0; n--) if (hidden.some(v => v.length > n && v.startsWith(s.slice(-n)))) return n; return 0; },
    page: `// Your keys are in the file ${file.slice(root.length + 1)}\n// Change them there. This page shows only dots.\n\n${found.map(s => `#define ${s.name.padEnd(22)} "${hidden.includes(s.value) ? '••••••••' : s.value}"`).join('\n')}\n`,
    ready: found.some(s => /DEVICE_KEY/.test(s.name) && hidden.includes(s.value))
  };
}
