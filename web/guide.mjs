// The tab "Guide" of a complete project: its file guide.md. Only the few signs that our guides use: titles (#), lists (- and 1.), tables (|), **strong**
// and `code`. Everything else is text: a guide in a project from the internet can bring no HTML, no link and no script into the page.
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const line = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
const kinds = [[/^- (.*)/, 'ul'], [/^\d+\. (.*)/, 'ol']], cells = l => l.replace(/^\||\|$/g, '').split('|').map(c => line(c.trim()));

export function draw(text) {
  const out = [];
  for (const block of String(text).replace(/\r/g, '').split(/\n{2,}|\n(?=#)|(?<=^#.*)\n/m)) {
    const lines = block.split('\n').filter(l => l.trim()), title = /^(#{1,3}) (.*)/.exec(lines[0] || ''), kind = kinds.find(([r]) => r.test(lines[0]));
    if (!lines.length) continue;
    if (title) out.push(`<h${title[1].length + 1}>${line(title[2])}</h${title[1].length + 1}>`, ...(lines.length > 1 ? [`<p>${line(lines.slice(1).join(' '))}</p>`] : []));
    else if (lines[0].startsWith('|')) { const [head, , ...rows] = lines; out.push(`<table><thead><tr>${cells(head).map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${cells(r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`); }
    else if (kind) out.push(`<${kind[1]}>${lines.reduce((all, l) => { const m = kind[0].exec(l); if (m) all.push(m[1]); else all[all.length - 1] += ` ${l.trim()}`; return all; }, []).map(l => `<li>${line(l)}</li>`).join('')}</${kind[1]}>`);
    else out.push(`<p>${line(lines.join(' '))}</p>`);
  }
  return out.join('');
}
