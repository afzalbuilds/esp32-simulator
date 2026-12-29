// A small code editor: a transparent text field on top of the colored text.
const keywords = new Set('if else for while do return break continue switch case default struct class enum const static new delete true false public private virtual override using namespace typedef sizeof this nullptr volatile unsigned template inline extern'.split(' '));
const kinds = new Set('void int long short float double bool char byte String uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t size_t auto'.split(' '));
const names = new Set('HIGH LOW INPUT OUTPUT INPUT_PULLUP INPUT_PULLDOWN LED_BUILTIN BOOT_PIN Serial WiFi ArduinoCloud READ READWRITE ON_CHANGE SECONDS NULL'.split(' '));
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
// With the flag m, $ is the end of a line. The end of the text is (?![\s\S]). A long comment needs that one.
const token = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S])))|(R"(\w*)\([\s\S]*?(?:\)\3"|(?![\s\S]))|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(^[ \t]*#[^\n]*)|(\b\d[\w.]*\b)|([A-Za-z_]\w*)(?=(\s*\()?)/gm;
export function color(source) {
  let out = '', at = 0;
  for (const m of source.matchAll(token)) {
    out += esc(source.slice(at, m.index));
    const [all, comment, string, , directive, number, word, call] = m;
    const c = comment ? 'c' : string ? 's' : directive ? 'p' : number ? 'n' : keywords.has(word) ? 'k' : kinds.has(word) || names.has(word) ? 't' : call ? 'f' : '';
    out += c ? `<span class="${c}">${esc(all)}</span>` : esc(all);
    at = m.index + all.length;
  }
  return out + esc(source.slice(at)) + '\n';
}
export function makeEditor(changed) {
  const text = document.querySelector('#text'), colors = document.querySelector('#colors'), lines = document.querySelector('#lines'), marks = document.querySelector('#marks');
  let bad = new Set();
  const paint = () => {
    colors.innerHTML = color(text.value);
    lines.innerHTML = text.value.split('\n').map((_, i) => bad.has(i + 1) ? `<b>${i + 1}</b>` : i + 1).join('\n') + '\n\n';
    marks.innerHTML = bad.size ? text.value.split('\n').map((_, i) => bad.has(i + 1) ? '<b></b>' : '').join('\n') + '\n\n' : '';
    scroll();
  };
  const scroll = () => { colors.scrollTop = lines.scrollTop = marks.scrollTop = text.scrollTop; colors.scrollLeft = text.scrollLeft; };
  text.addEventListener('scroll', scroll);
  text.addEventListener('input', () => { paint(); changed(text.value); });
  text.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.shiftKey && !text.readOnly) { e.preventDefault(); document.execCommand('insertText', false, '  '); }
    if (e.key === 'Enter' && !text.readOnly) {
      e.preventDefault();
      const line = text.value.slice(0, text.selectionStart).split('\n').pop();
      document.execCommand('insertText', false, `\n${/^\s*/.exec(line)[0]}${/\{\s*$/.test(line) ? '  ' : ''}`);
    }
  });
  return {
    show(value, readOnly = false) { bad = new Set(); text.value = value; text.readOnly = readOnly; text.scrollTop = text.scrollLeft = 0; paint(); },
    mark(numbers) { bad = new Set(numbers); paint(); },
    /** Puts the cursor at the start of a line and shows it. */
    go(line) { const start = text.value.split('\n').slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0); text.focus({ preventScroll: true }); text.setSelectionRange(start, start); text.scrollTop = Math.max(0, (line - 4) * parseFloat(getComputedStyle(text).lineHeight)); }
  };
}
