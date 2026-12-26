// Turns an Arduino sketch into C++: adds the include and the function prototypes that the Arduino IDE adds too.

/** Same length as the source, but comments, strings and characters are blanks. Makes searching safe. */
export function blank(source) {
  let out = '', i = 0;
  const skip = end => { while (i < end) { out += source[i] === '\n' ? '\n' : ' '; i++; } };
  while (i < source.length) {
    const two = source.slice(i, i + 2);
    if (two === '//') { const e = source.indexOf('\n', i); skip(e < 0 ? source.length : e); }
    else if (two === '/*') { const e = source.indexOf('*/', i + 2); skip(e < 0 ? source.length : e + 2); }
    else if (two === 'R"') { const open = source.indexOf('(', i), mark = `)${source.slice(i + 2, open)}"`, e = source.indexOf(mark, open); skip(e < 0 ? source.length : e + mark.length); }
    else if (source[i] === '"' || (source[i] === "'" && !/[0-9a-fA-F]/.test(source[i - 1] || ''))) {
      const q = source[i]; let e = i + 1;
      while (e < source.length && source[e] !== q && source[e] !== '\n') e += source[e] === '\\' ? 2 : 1;
      skip(Math.min(e + 1, source.length));
    } else out += source[i++];
  }
  return out;
}

/** Finds functions that are written at the top level. */
export function findFunctions(source) {
  const code = blank(source).replace(/^[ \t]*#(?:[^\n\\]|\\[^\n]|\\\n)*/gm, m => m.replace(/[^\n]/g, ' '));
  const found = [];
  let depth = 0, start = 0;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === '{') {
      if (depth++ === 0) {
        const head = code.slice(start, i), m = /^\s*((?:[A-Za-z_][\w:<>,]*[\s*&]+)+)([A-Za-z_]\w*)\s*(\([^{}]*\))\s*$/.exec(head);
        if (m && !/\b(struct|class|enum|union|namespace|return|else|template|operator|typedef|extern|new)\b/.test(m[1]) && !/=/.test(m[1])) {
          const at = start + head.search(/\S/), args = source.slice(start, i).slice(head.indexOf(m[3], head.indexOf(m[2])));
          const plain = blank(args).trim() === m[3] ? m[3] : m[3];
          found.push({ name: m[2], at, prototype: `${m[1].trim().replace(/\s+/g, ' ')} ${m[2]}${plain.replace(/\s+/g, ' ')};`, hasDefault: /=/.test(m[3]) });
        }
      }
    } else if (c === '}') { if (--depth <= 0) { depth = 0; start = i + 1; } }
    else if (c === ';' && depth === 0) start = i + 1;
  }
  return found;
}

export function toCpp(name, source) {
  source = source.replace(/\r\n/g, '\n');
  const functions = findFunctions(source), lineOf = at => source.slice(0, at).split('\n').length;
  const file = JSON.stringify(name);
  if (!functions.length) return `#include <Arduino.h>\n#line 1 ${file}\n${source}\n`;
  const at = functions[0].at, declared = blank(source);
  const prototypes = functions.filter(f => !f.hasDefault && !new RegExp(`\\b${f.name}\\s*\\([^{};]*\\)\\s*;`).test(declared.slice(0, f.at).split('{')[0]))
    .map(f => `#line ${lineOf(f.at)} ${file}\n${f.prototype}`);
  return `#include <Arduino.h>\n#line 1 ${file}\n${source.slice(0, at)}\n${prototypes.join('\n')}\n#line ${lineOf(at)} ${file}\n${source.slice(at)}\n`;
}
