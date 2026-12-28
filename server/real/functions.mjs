// The Arduino IDE lets a sketch use a function before the line where it is written. For that, arduino-cli asks a helper for a list of all
// functions, and declares them at the top. The usual helper, ctags, is an old program for Intel processors: newer Macs cannot run it
// without another program from Apple. This file gives the same answer, in the format of ctags: name, file, line of text, and "field:value".
//   node functions.mjs sketch.cpp
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { blank } from '../sketch.mjs';

const spaces = text => text.replace(/[^\n]/g, ' '), one = text => text.replace(/\s+/g, ' ').trim();
/** Where the bracket that ends at "end" begins. */
function opening(code, end) { for (let i = end, depth = 0; i >= 0; i--) { if (code[i] === ')') depth++; else if (code[i] === '(' && !--depth) return i; } return -1; }

/** What a statement says when it is a function: { name, type, args, at }. "at" is the place of the name in it. */
function readFunction(head) {
  const text = head.replace(/\bnoexcept\s*$/, spaces).trimEnd();
  if (!text.endsWith(')')) return null;
  const open = opening(text, text.length - 1), m = open > 0 && /^([\s\S]*?[\s*&>])([A-Za-z_]\w*)\s*$/.exec(text.slice(0, open));
  if (!m || /^(?:if|for|while|switch|return|sizeof|catch)$/.test(m[2])) return null;
  const type = one(m[1]);
  if (!type || !/^[\w:<>,*& ]+$/.test(type) || /\b(?:return|else|new|operator|typedef|using|struct|class|enum|union|namespace|goto|case)\b/.test(type)) return null;
  return { name: m[2], type, args: one(text.slice(open)), at: m[1].length };
}

/** Everything at the top level of a sketch that came through the preprocessor of the compiler: [{ name, kind, at, type, args }] */
export function topLevel(source) {
  // Lines like: # 12 "file". And attributes, for example what stands behind IRAM_ATTR.
  let code = blank(source).replace(/^[ \t]*#(?:[^\n\\]|\\[^\n]|\\\n)*/gm, spaces);
  code = code.replace(/\b__attribute__\s*\(\([\s\S]*?\)\s*\)(?:\s*\))?/g, spaces);
  const found = [], blocks = [];   // blocks: what every "{" that is open now belongs to
  let start = 0;
  for (let i = 0; i < code.length; i++) {
    const c = code[i], top = blocks.every(b => b === 'extern');
    if (c === '{') {
      const head = code.slice(start, i), f = top && readFunction(head);
      if (f) found.push({ kind: 'function', name: f.name, at: start + f.at, type: f.type, args: f.args });
      blocks.push(!top ? 'inside' : f ? 'function' : /^\s*extern\s*$/.test(head) ? 'extern' : /^\s*(?:inline\s+)?namespace\b/.test(head) || /\)[^=]*$/.test(head) ? 'function' : 'value');
      if (blocks.at(-1) === 'extern') start = i + 1;
    } else if (c === '}') { const was = blocks.pop(); if (blocks.every(b => b === 'extern') && was !== 'value') start = i + 1; }   // after a struct or a list of values comes a ";"
    else if (c === ';' && top) {
      const head = code.slice(start, i), f = readFunction(head), name = f?.name || /([A-Za-z_]\w*)\s*(?:\[[^\]]*\]\s*)*(?:$|=|\()/.exec(head)?.[1];
      if (name) found.push({ kind: f ? 'prototype' : 'variable', name, at: f ? start + f.at : start + Math.max(0, head.search(new RegExp(`\\b${name}\\b`))), type: f?.type, args: f?.args });
      start = i + 1;
    }
  }
  return found;
}

/** The same list as ctags writes it. The line and the file come from the marks of the preprocessor. */
export function asTags(source) {
  const starts = [0], where = [];
  for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) starts.push(i + 1);
  let file = '', line = 0;
  for (let n = 0; n < starts.length; n++) {
    const m = /^[ \t]*#(?:line)?[ \t]+(\d+)[ \t]+"((?:[^"\\]|\\.)*)"/.exec(source.slice(starts[n], starts[n + 1] ?? source.length));
    if (m) { line = +m[1] - 1; file = m[2]; }
    where.push({ file, line: m ? line : line++ + 1 });
    if (m) line = +m[1] - 1;
  }
  let n = 0;
  return topLevel(source).map(t => {
    while (n + 1 < starts.length && starts[n + 1] <= t.at) n++;
    const text = source.slice(starts[n], starts[n + 1] ?? source.length).replace(/\r?\n$/, '').replace(/[\\/]/g, '\\$&');
    // ctags leaves out words like "static", and what stands between < and >.
    const type = t.type && one((/^template\b/.test(t.type) ? `template ${t.type.replace(/^template\s*<[^>]*>/, '')}` : t.type).replace(/\b(?:static|inline|extern|constexpr)\b/g, '').replace(/<.*>/g, ''));
    return `${t.name}\t${where[n].file}\t/^${text}$/;"\tkind:${t.kind}\tline:${where[n].line}${t.type ? `\tsignature:${t.args}\treturntype:${type.replace(/ ?([*&]) ?/g, '$1')}` : ''}`;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.stdout.write(asTags(readFileSync(process.argv.at(-1), 'utf8')).map(l => `${l}\n`).join(''));
