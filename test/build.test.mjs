// When does a Start need the compiler, and when not? A program that is older than its sketch or its libraries would be the worst answer.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The libraries of these tests are in a folder of their own. What was compiled before is used again.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), folder = mkdtempSync(join(tmpdir(), 'simulator-build-')), windows = process.platform === 'win32';
process.env.SIMULATOR_CACHE ||= join(process.env.SIMULATOR_DATA || root, '.cache');
process.env.SIMULATOR_DATA = folder;
after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const put = (file, text) => { const at = join(folder, file); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, text); return at; };
// A small program in front of the compiler. It gives the answer about the headers of the file $LATE only after the answer about another file. Windows does not start a script in place of a program.
if (!windows) process.env.CXX = (() => {
  const at = put('late-compiler', `#!/bin/sh
for last; do :; done
case " $* " in *" -M "*) ;; *) exec ${process.env.CXX || 'c++'} "$@";; esac
${process.env.CXX || 'c++'} "$@" > "$0.$$"; code=$?
if [ -n "$LATE" ]; then case "$last" in
  *"$LATE") n=0; while [ ! -e "$0.first" ] && [ $n -lt 50 ]; do sleep 0.1; n=$((n+1)); done; sleep 0.3;;
  *) : > "$0.first";;
esac; fi
cat "$0.$$"; rm -f "$0.$$"; exit $code
`);
  rmSync(`${at}.first`, { force: true }); execFileSync('chmod', ['+x', at]);
  return at;
})();
const { build, missingIn, starts } = await import('../server/build.mjs');

/** A library with one header and one source file. */
const library = (name, header = '', source = '') => {
  put(`libraries/${name}/library.properties`, `name=${name}\nversion=1.0.0\n`);
  put(`libraries/${name}/src/${name}.h`, `#pragma once\nint ${name}();\n${header}`);
  put(`libraries/${name}/src/${name}.cpp`, `#include "${name}.h"\n${source}\nint ${name}() { return 1; }\n`);
};
/** Builds, and says what the compiler had to do for it. */
async function built(files, dir, options) {
  const before = { ...starts }, r = await build(files, join(folder, 'work', dir), undefined, options);
  return { ...r, starts: Object.fromEntries(Object.entries(starts).map(([what, n]) => [what, n - before[what]])) };
}

test('the missing headers come in the order of the files, also when the answers come in another order', async () => {
  const give = {}, asked = missingIn(['a', 'b', 'c'], f => new Promise(r => { give[f] = r; }));
  for (const [f, list] of [['c', ['both.h', 'c.h']], ['b', ['b.h']], ['a', ['a.h', 'both.h']]]) { give[f](list); await new Promise(setImmediate); }
  assert.deepEqual([...await asked], [['a.h', 'a'], ['both.h', 'a'], ['b.h', 'b'], ['c.h', 'c']]);
});

test('the libraries keep their order, so no file of a library is compiled again', { skip: windows && 'Windows does not start a script in place of the compiler' }, async () => {
  library('TutsTestOne'); library('TutsTestTwo');
  const files = { 'sketch.ino': '#include <TutsTestOne.h>\nvoid setup() { TutsTestOne(); }\nvoid loop() {}\n', 'second.cpp': '#include <TutsTestTwo.h>\nint second() { return TutsTestTwo(); }\n' };
  try {
    for (const late of ['sketch.ino.cpp', 'second.cpp']) {   // the last answer is about this file
      process.env.LATE = late; rmSync(`${process.env.CXX}.first`, { force: true });
      const r = await built({ ...files, 'sketch.ino': `${files['sketch.ino']}// ${late}\n` }, 'order');
      assert.ok(r.ok, JSON.stringify(r.errors));
      assert.deepEqual(r.libraries, ['TutsTestOne 1.0.0', 'TutsTestTwo 1.0.0']);
      if (late === 'second.cpp') assert.equal(r.starts.compile, 2, 'only the two files of the sketch');
    }
  } finally { delete process.env.LATE; }
});
