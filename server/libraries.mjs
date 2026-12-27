// Installs Arduino libraries from the official list of Arduino, into the folder "libraries" of the simulator.
// It works only when somebody asks for it: with a click on the page, or with "node simulator.mjs --install". Every file is compared with its checksum in the list.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { allLibraries, home, knownHeaders } from './build.mjs';
import { readZip } from './zip.mjs';

const source = 'https://downloads.arduino.cc/libraries/', folder = join(home, 'libraries'), saved = join(home, '.cache', 'library_index.json.gz');
const numbers = v => String(v).split(/[.+-]/).map(n => parseInt(n, 10) || 0);
const newer = (a, b) => { const x = numbers(a), y = numbers(b); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };

async function download(url, most, say = () => {}) {
  if (!url.startsWith(source)) throw new Error('This library is not on the server of Arduino.');
  let answer;
  try { answer = await fetch(url, { signal: AbortSignal.timeout(180000) }); } catch { throw new Error('The server of Arduino does not answer. Is this computer online?'); }
  if (!answer.ok) throw new Error(`The server of Arduino answered with the number ${answer.status}. Try again later.`);
  const parts = [];
  let size = 0;
  for await (const p of answer.body) { parts.push(p); size += p.length; if (size > most) throw new Error('This file is too big.'); say(size); }
  return Buffer.concat(parts);
}

let index = null, loading = null;
/** The list of all libraries: { name: [versions, the newest one first] }. A new list is loaded once a day at most. */
async function list() {
  const age = async () => Date.now() - (await stat(saved).catch(() => ({ mtimeMs: 0 }))).mtimeMs, day = 864e5;
  if (index && Date.now() - index.read < day) return index.names;
  return loading ||= (async () => {
    let zip = await age() < day ? await readFile(saved) : null;
    if (!zip) {
      try { zip = await download(`${source}library_index.json.gz`, 80e6); await mkdir(dirname(saved), { recursive: true }); await writeFile(saved, zip); }
      catch (e) { zip = await readFile(saved).catch(() => { throw e; }); }   // an old list is better than none
    }
    const names = new Map();
    for (const l of JSON.parse(gunzipSync(zip)).libraries) {
      const entry = { name: l.name, version: l.version, url: l.url, size: l.size, checksum: l.checksum, needs: (l.dependencies || []).map(d => d.name), about: l.sentence || '', author: String(l.author || '').replace(/\s*<[^>]*>/g, ''), boards: l.architectures || ['*'], headers: l.providesIncludes || [] };
      if (names.has(l.name)) names.get(l.name).push(entry); else names.set(l.name, [entry]);
    }
    for (const versions of names.values()) versions.sort((a, b) => newer(b.version, a.version));
    index = { names, read: Date.now() };
    return names;
  })().finally(() => { loading = null; });
}
const mine = lib => lib.dir.startsWith(folder);
/** What is installed, here and in the folder of the Arduino IDE. Only those in the own folder can be removed. */
export async function installed() { return (await allLibraries()).map(l => ({ name: l.name, version: l.version, about: l.about, own: mine(l) })).sort((a, b) => a.name.localeCompare(b.name)); }

export async function search(text) {
  const words = String(text).toLowerCase().split(/\s+/).filter(Boolean), names = await list(), have = new Map((await installed()).map(l => [l.name, l]));
  if (!words.length) return [];
  const whole = words.join(' '), header = /^\S+\.(h|hpp)$/.test(whole), known = Object.entries(knownHeaders).find(([h]) => h.toLowerCase() === whole)?.[1], found = [];
  for (const [name, [l]] of names) {
    const low = name.toLowerCase(), all = `${low} ${l.about.toLowerCase()} ${l.author.toLowerCase()}`;
    if (header ? name !== known && !l.headers.some(h => h.toLowerCase() === whole) : !words.every(w => all.includes(w))) continue;
    const score = (name === known ? 300 : 0) + (header && low.replace(/[^a-z0-9]/g, '') === whole.replace(/\.h(pp)?$/, '').replace(/[^a-z0-9]/g, '') ? 150 : 0) + (low === whole ? 100 : 0) + (low.startsWith(whole) ? 30 : 0) + (words.every(w => low.includes(w)) ? 20 : 0) + (l.boards.some(b => b === '*' || b === 'esp32') ? 5 : -40) - low.length / 50;
    found.push({ score, l });
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 40).map(({ l }) => ({ name: l.name, version: l.version, about: l.about, author: l.author, needs: l.needs, installed: have.get(l.name)?.version || '', own: !!have.get(l.name)?.own }));
}

/** Installs a library and everything that it needs. wanted: "name" or "name@version". Returns the names of what is new. */
export async function install(wanted, say = () => {}, { alone = false } = {}) {
  const [, name, version] = /^(.+?)(?:@([\w.+-]+))?$/.exec(String(wanted).trim()) || [], names = await list(), done = [];
  if (!names.has(name)) throw new Error(`Arduino has no library with the name "${name}".`);
  const have = await allLibraries(), queue = [{ name, version, first: true }], seen = new Set();
  for (const job of queue) {
    if (seen.has(job.name) || !names.has(job.name)) continue;
    seen.add(job.name);
    const l = job.version ? names.get(job.name).find(v => v.version === job.version) : names.get(job.name)[0], there = have.find(h => h.name === job.name);
    if (!l) throw new Error(`The library "${job.name}" has no version ${job.version}.`);
    if (!alone) queue.push(...l.needs.map(n => ({ name: n })));
    if (there && (!job.first || (there.version === l.version && mine(there)))) continue;   // a library that another one needs is only installed when it is missing
    await get(l, say);
    done.push(`${l.name} ${l.version}`);
  }
  return done;
}
const folderName = name => name.replace(/[^\w.-]+/g, '_');
async function get(l, say) {
  const [kind, sum] = String(l.checksum).split(':');
  if (kind !== 'SHA-256') throw new Error(`The list has no usable checksum for "${l.name}".`);
  const zip = await download(l.url, 200e6, size => say(`${l.name}: ${Math.min(100, Math.round(size / l.size * 100))} %`));
  if (createHash('sha256').update(zip).digest('hex') !== sum.toLowerCase()) throw new Error(`The file of "${l.name}" is not the one from the list of Arduino. It was not installed.`);
  // First into a folder that starts with a dot. The simulator does not look there, so nobody sees half of a library.
  const target = join(folder, folderName(l.name)), fresh = join(folder, `.${folderName(l.name)}.new`), old = join(folder, `.${folderName(l.name)}.old`);
  await rm(fresh, { recursive: true, force: true });
  for (const f of readZip(zip)) {
    const place = f.name.split('/').slice(1);   // the files are in a folder "Name-1.2.3"
    if (!place.length || place.some(p => p.startsWith('.git'))) continue;
    const file = join(fresh, ...place);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, f.data());
  }
  if (!existsSync(join(fresh, 'library.properties'))) throw new Error(`"${l.name}" is not a library that this program understands.`);
  await rm(old, { recursive: true, force: true });
  if (existsSync(target)) await rename(target, old);
  await rename(fresh, target);
  await rm(old, { recursive: true, force: true });
}
export async function remove(name) {
  const lib = (await allLibraries()).find(l => l.name === name);
  if (!lib) throw new Error('This library is not installed.');
  if (!mine(lib)) throw new Error('This library belongs to the Arduino IDE. Remove it there.');
  await rm(lib.dir, { recursive: true, force: true });
}
