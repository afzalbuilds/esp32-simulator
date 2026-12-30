// The window "Open a project": all examples and the user's own projects, with pictures, topics and a search.
import { esc } from '/parts/shared.mjs';

const $ = s => document.querySelector(s), mine = 'My projects', all = 'All examples';

/** open(folder, name): the user chose a project. file(): the user wants to open a file. now(): "examples/01-blink", the one in the page. */
export function makeGallery({ open, file, now }) {
  const window_ = $('#gallery'), find = $('#find-project');
  let list = { topics: [], examples: [], projects: [] }, topic = all;
  const topicOf = p => p.topic || 'More examples', words = () => find.value.toLowerCase().split(/\s+/).filter(Boolean);
  const card = (folder, p) => `<button class="card" data-open="${folder}/${esc(p.name)}"${now() === `${folder}/${p.name}` ? ' aria-current="true"' : ''}><img class="picture" alt="" loading="lazy" draggable="false" src="/api/picture?folder=${folder}&amp;name=${encodeURIComponent(p.name)}"><span><b>${esc(p.title)}</b><small>${esc(p.about)}</small>${p.board ? `<small class="of"><svg class="icon" aria-hidden="true"><use href="#i-board"/></svg>${esc(p.board.replace(/ \(.*/, ''))}</small>` : ''}</span></button>`;
  function draw() {
    const w = words(), count = new Map([[mine, list.projects.length], [all, list.examples.length], ...list.topics.map(t => [t, 0])]);
    for (const p of list.examples) count.set(topicOf(p), (count.get(topicOf(p)) || 0) + 1);
    if (!count.has(topic)) topic = all;
    $('#topics').innerHTML = [...count].map(([t, n]) => `<button aria-pressed="${!w.length && t === topic}" data-topic="${esc(t)}">${esc(t)}<span>${n}</span></button>`).join('');
    const fits = p => w.every(x => `${p.title} ${p.about} ${p.board || ''} ${p.name}`.toLowerCase().includes(x));
    const examples = list.examples.filter(p => w.length ? fits(p) : topic === all || topicOf(p) === topic), projects = list.projects.filter(p => w.length ? fits(p) : topic === mine);
    $('#project-list').innerHTML = [...projects.map(p => card('projects', p)), ...examples.map(p => card('examples', p))].join('');
    $('#no-project').hidden = projects.length + examples.length > 0;
    $('#no-project').textContent = w.length ? 'No project has these words. Try a shorter one.' : 'No projects yet. Open an example and press Save.';
  }
  const choose = b => { window_.close(); open(...b.dataset.open.split('/')); };
  $('#topics').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; topic = b.dataset.topic; find.value = ''; draw(); $('#projects').scrollTop = 0; $('#topics [aria-pressed=true]').focus(); });
  $('#project-list').addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) choose(b); });
  find.addEventListener('input', () => { draw(); $('#projects').scrollTop = 0; });
  find.addEventListener('keydown', e => { if (e.key === 'Enter' && words().length) { e.preventDefault(); const b = $('#project-list [data-open]'); if (b) choose(b); } });
  $('#gallery-file').addEventListener('click', () => { window_.close(); file(); });
  $('#gallery-close').addEventListener('click', () => window_.close());
  window_.addEventListener('click', e => { if (e.target === window_) window_.close(); });   // beside the window
  $('#project').addEventListener('click', async () => { find.value = ''; draw(); window_.showModal(); const old = JSON.stringify(list); await load().catch(() => {}); if (JSON.stringify(list) !== old) draw(); });   // somebody may have saved a project in another window. Only then the buttons are new: a click on an old one would be lost
  async function load() { list = { topics: [], ...await (await fetch('/api/list')).json() }; return list; }
  return { load };
}
