// Checks the colors of the code editor. It needs no browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { color } from '../web/editor.mjs';

const plain = html => html.replace(/<[^>]*>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');

test('A comment over several lines has one color, and the code after it has its own', () => {
  const comment = '/*\n  The default is 0, onLedChange() gets a new value.\n*/', out = color(`${comment}\nvoid setup() {}`);
  assert.ok(out.startsWith(`<span class="c">${comment}</span>\n<span class="t">void</span>`), out);
});
test('A comment without an end colors the rest', () => {
  assert.equal(color('int a;\n/* new\nint b;'), '<span class="t">int</span> a;\n<span class="c">/* new\nint b;</span>\n');
});
test('A raw text over several lines has one color', () => {
  assert.equal(color('R"(new\n1)" 2'), '<span class="s">R"(new\n1)"</span> <span class="n">2</span>\n');
});
test('Colors never change the text', () => {
  const source = '#include <WiFi.h>\n/* a < b\n && c */\nconst char* t = "x > y"; // you’ll see\nif (a < 1 && b) { t = \'\\n\'; }';
  assert.equal(plain(color(source)), source + '\n');
});
