// The files of a board. LittleFS, SPIFFS, FFat and the memory cards are folders of this computer: .cache/flash/<project>/<place>
// The sketch uses the same folders, see runtime/src/files.cpp.
// A project can bring files of its own: its folder "data" goes into the flash memory, its folder "sd" onto the card.
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { home } from './build.mjs';

export const flash = join(home, '.cache', 'flash');
const inFlash = { littlefs: 'LittleFS', spiffs: 'SPIFFS', ffat: 'FFat' }, places = /^(littlefs|spiffs|ffat|sd-[\w-]+)$/;
/** Names on the board can have letters that Windows does not allow. The same rule is in runtime/src/files.cpp. */
export function toDisk(name) {
  const device = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name);
  return [...Buffer.from(name)].map((c, i, all) => c < 32 || c > 126 || '<>:"|?*\\%/'.includes(String.fromCharCode(c)) || (i === all.length - 1 && (c === 46 || c === 32)) || (device && !i) ? `%${c.toString(16).toUpperCase().padStart(2, '0')}` : String.fromCharCode(c)).join('');
}
export const fromDisk = name => Buffer.from(name.replace(/%([0-9A-Fa-f]{2})|([^%]+|%)/g, (_, code, rest) => code ? code.toLowerCase() : Buffer.from(rest).toString('hex')), 'hex').toString();
/** The second board with the same project has a number after its name, see memory() in session.mjs. */
const clean = project => /^[\w-]+\.\d+$/.test(project) ? project : String(project).replace(/[^\w-]/g, '') || 'sketch';
export const folderOf = project => join(flash, clean(project));

/** Everything in a folder. A folder that this computer cannot read counts as empty, or with "strict" it is an error. */
export async function walk(dir, path = '', strict = false) {
  const out = [];
  for (const e of (await readdir(dir, { withFileTypes: true }).catch(e => { if (strict && e.code !== 'ENOENT') throw e; return []; })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.isDirectory()) out.push(...await walk(join(dir, e.name), `${path}/${fromDisk(e.name)}`, strict));
    else if (e.isFile()) out.push({ path: `${path}/${fromDisk(e.name)}`, size: (await stat(join(dir, e.name)).catch(() => ({ size: 0 }))).size });
  }
  return out;
}
/** Everything that is on the board and on its cards. */
export async function listFiles(project) {
  const out = [];
  for (const e of await readdir(folderOf(project), { withFileTypes: true }).catch(() => [])) if (e.isDirectory() && places.test(e.name)) out.push({ place: e.name, label: inFlash[e.name] || 'Memory card', files: await walk(join(folderOf(project), e.name)) });
  return out.sort((a, b) => a.place.localeCompare(b.place));
}
/** The place on this computer. Nothing outside of the folder of the board can be named. */
function onDisk(project, place, path) {
  const parts = String(path).split('/').filter(Boolean);
  if (!places.test(place) || !parts.length || parts.some(p => p === '..' || p === '.')) throw new Error('This file name is not allowed.');
  return join(folderOf(project), place, ...parts.map(toDisk));
}
export const getFile = (project, place, path) => readFile(onDisk(project, place, path));
export async function putFile(project, place, path, data) {
  const file = onDisk(project, place, path);
  if (data.length > (place.startsWith('sd-') ? 8e6 : 1.4e6)) throw new Error('This file is too big for the board.');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
}
export const deleteFile = (project, place, path) => rm(onDisk(project, place, path), { force: true });
/** What "Erase flash" deletes. A memory card keeps its files, as on the desk. */
export async function eraseFiles(project) { for (const place of Object.keys(inFlash)) await rm(join(folderOf(project), place), { recursive: true, force: true }); for (const f of ['data.txt', 'real-littlefs.txt', 'real-spiffs.txt']) await rm(join(folderOf(project), f), { force: true }); }

const copyOver = async (from, to) => { for (const f of await walk(from)) { const target = join(to, ...f.path.split('/').filter(Boolean).map(toDisk)); await mkdir(dirname(target), { recursive: true }); await cp(join(from, ...f.path.split('/').filter(Boolean)), target); } };
/** Does the project have files for the flash memory? */
export const hasData = async source => !!source && (await walk(join(source, 'data'))).length > 0;

/**
 * Before a new sketch starts. It copies only what changed since the last time, so files that the sketch wrote stay.
 * New files for the flash replace everything that is in LittleFS and SPIFFS, as an upload does on the real board.
 * toFlash: false for a board whose flash we cannot fill, an Uno or a Pico.
 */
export async function uploadFiles(project, source, cards, toFlash = true) {
  if (!source) return [];
  const done = [];
  for (const [folder, targets] of [['data', toFlash ? ['littlefs', 'spiffs'] : []], ['sd', cards.map(id => `sd-${id}`)]]) {
    const from = join(source, folder), list = await walk(from);
    if (!list.length || !targets.length) continue;
    const hash = createHash('sha1').update(targets.join());
    for (const f of list) hash.update(`${f.path}\0`).update(await readFile(join(from, ...f.path.split('/').filter(Boolean))));
    const mark = join(folderOf(project), `${folder}.txt`), now = hash.digest('hex');
    if (await readFile(mark, 'utf8').catch(() => '') === now) continue;
    for (const t of targets) { if (folder === 'data') await rm(join(folderOf(project), t), { recursive: true, force: true }); await copyOver(from, join(folderOf(project), t)); }
    await writeFile(mark, now);
    done.push(...list.map(f => f.path));
  }
  return done;
}
