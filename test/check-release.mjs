// Looks through every file that would be published: keys, private paths, forgotten files.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { root } from '../server/build.mjs';

const problems = [], ignored = /^(\.cache|secrets|projects|simulator-data|local|engine|node_modules|\.git)(\/|$)|^libraries\/(?!README\.md)|(^|\/)\.DS_Store$|\.log$/;
const files = (function walk(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(e => { const p = join(dir, e.name), r = relative(root, p).replaceAll('\\', '/'); return ignored.test(r) ? [] : e.isDirectory() ? walk(p) : [r]; }); })(root);
const examples = readdirSync(join(root, 'examples'), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);
const rules = [
  [/\/Users\/(?!name\b)\w+|\/home\/(?!name\b)\w+|\/Volumes\/\w+|C:\\Users\\/, 'private path'],
  [/[\w.+-]+@(?!example\.com)[\w-]+\.(com|org|net|cc|io|de)\b/, 'e-mail address'],
  [/-----BEGIN (RSA |EC |)PRIVATE KEY-----|\bgh[pousr]_\w{30}|\bsk-[\w-]{20}|\bAKIA[0-9A-Z]{16}\b/, 'key'],
  [/SECRET_DEVICE_KEY\s+"(?!placeholder-not-a-real-key")[^"]+"/, 'device key'],
  [/\b(udemy|coursera)\b/i, 'name of a course platform']
];
for (const f of files) {
  if (statSync(join(root, f)).size > 1.5e6) problems.push(`${f}: bigger than 1.5 MB`);
  if (/\.(png|jpg|ico)$/.test(f) || f === 'test/check-release.mjs' || f === 'test/session.test.mjs') continue;
  readFileSync(join(root, f), 'utf8').split('\n').forEach((line, i) => { for (const [r, what] of rules) if (r.test(line)) problems.push(`${f}:${i + 1}: ${what}: ${line.trim().slice(0, 90)}`); });
}
for (const f of ['README.md', 'LICENSE', 'THIRD-PARTY.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'docs/INSTALL.md', 'docs/USE.md', 'docs/PARTS.md', 'docs/LIMITS.md', 'docs/DOCKER.md', 'docs/REAL-HARDWARE.md', 'docs/MCP.md', 'docs/TESTING.md', 'action.yml', 'docs/screenshot.png', 'docs/real-hardware.png', '.gitignore', 'secrets.example.h']) if (!existsSync(join(root, f))) problems.push(`${f} is missing`);
for (const n of examples) for (const f of ['sketch.ino', 'circuit.json', 'test.json']) if (!existsSync(join(root, 'examples', n, f))) problems.push(`examples/${n}/${f} is missing`);
for (const f of files.filter(f => f.endsWith('.md'))) for (const m of readFileSync(join(root, f), 'utf8').matchAll(/\]\((?!https?:|#)([^)\s]+)\)/g)) {
  const [file, part] = m[1].split('#'), to = join(root, f, '..', file);
  const heads = () => readFileSync(to, 'utf8').split('\n').filter(l => /^#+ /.test(l)).map(l => l.replace(/^#+ /, '').toLowerCase().replace(/[^\w -]/g, '').replaceAll(' ', '-'));
  if (!existsSync(to) || (part && !heads().includes(part))) problems.push(`${f}: the link ${m[1]} goes nowhere`);
}
const { types } = await import('../parts/index.mjs'), used = new Set(examples.flatMap(n => JSON.parse(readFileSync(join(root, 'examples', n, 'circuit.json'))).parts.map(p => p.type)));
for (const t of types) if (!used.has(t)) problems.push(`the part ${t} has no example`);
const readme = readFileSync(join(root, 'README.md'), 'utf8');
for (const n of examples) { const { title } = JSON.parse(readFileSync(join(root, 'examples', n, 'circuit.json'))); if (!readme.includes(title)) problems.push(`README.md: the list of examples has no "${title}"`); }
// The gallery of the page shows the examples by topic. Each one must be there exactly once.
const listed = Object.values(JSON.parse(readFileSync(join(root, 'examples', 'topics.json')))).flat();
for (const n of examples) if (listed.filter(x => x === n).length !== 1) problems.push(`examples/topics.json: ${n} must be there exactly once`);
for (const n of listed) if (!examples.includes(n)) problems.push(`examples/topics.json: there is no example ${n}`);
// A complete project has a guide. A beginner must find the same titles in each one, and the examples that it names must be there.
const titles = examples.map(n => JSON.parse(readFileSync(join(root, 'examples', n, 'circuit.json'))).title);
for (const n of examples) {
  const file = join(root, 'examples', n, 'guide.md'), guide = existsSync(file) ? readFileSync(file, 'utf8') : null;
  if (guide === null) continue;
  for (const t of ['Try it', 'How it works', 'If something does not work', 'Make it your own', 'Short examples about its parts']) if (!guide.includes(`\n## ${t}\n`)) problems.push(`examples/${n}/guide.md has no title "${t}"`);
  for (const [, name] of guide.matchAll(/\| (\d{2,3}-[\w-]+) \|/g)) if (!examples.includes(name)) problems.push(`examples/${n}/guide.md: there is no example ${name}`);
  for (const [, title] of guide.matchAll(/(?:example|project|Choose) \*\*([^*]+)\*\*/g)) if (!titles.includes(title)) problems.push(`examples/${n}/guide.md: no example has the title "${title}"`);
}
// The documents say how many parts and examples there are. REAL-HARDWARE.md also tells which tests ran with how many examples.
const count = { parts: types.length, examples: examples.length };
for (const f of ['README.md', 'docs/PARTS.md', 'docs/LIMITS.md', 'docs/USE.md', 'docs/REAL-HARDWARE.md']) for (const [all, n, what] of readFileSync(join(root, f), 'utf8').matchAll(/\b(\d+) (parts|examples)\b/g)) if (+n !== count[what] && !(what === 'examples' && f === 'docs/REAL-HARDWARE.md')) problems.push(`${f}: "${all}", but there are ${count[what]}`);
// Two files of the runtime with a type of the same name: the linker takes one of them for both, and a sketch crashes somewhere else.
const typesOf = new Map();
for (const f of files.filter(f => /^runtime\/src\/\w+\.cpp$/.test(f))) for (const [, name] of readFileSync(join(root, f), 'utf8').matchAll(/^(?:struct|class|union) (\w+)(?: : [^;{]+)? \{/gm)) { if (typesOf.has(name) && typesOf.get(name) !== f) problems.push(`${f} and ${typesOf.get(name)} both have a type with the name ${name}`); typesOf.set(name, f); }
// The guide for tests: every step in it must be right, and no step may be missing.
const { badStep, casesOf, kinds } = await import('../server/steps.mjs'), guide = existsSync(join(root, 'docs/TESTING.md')) ? readFileSync(join(root, 'docs/TESTING.md'), 'utf8') : '';
try {
  const steps = [...[...guide.matchAll(/```json\n([^]*?)```/g)].flatMap(m => casesOf(JSON.parse(m[1])).flatMap(t => t.steps)), ...[...guide.matchAll(/`(\{ "[^`]*\})`/g)].map(m => JSON.parse(m[1].replace('{ … }', '{}')))];
  for (const step of steps) if (badStep(step)) problems.push(`docs/TESTING.md: ${JSON.stringify(step)}: ${badStep(step)}`);
  for (const kind of Object.keys(kinds)) if (!steps.some(s => kind in s)) problems.push(`docs/TESTING.md: the step ${kind} is missing`);
} catch (e) { problems.push(`docs/TESTING.md: ${e.message}`); }
console.log(problems.length ? problems.join('\n') : `Nothing found in ${files.length} files.`);
process.exit(problems.length ? 1 : 0);
