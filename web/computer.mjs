// The tab "USB": what the computer at the USB port has got from a board that is a keyboard, a mouse or a game controller. See server/computer.mjs.
import { esc } from '/parts/shared.mjs';

const hats = ['', '↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
/** ask: tells the server what the person does. */
export function makeComputer(ask) {
  const $ = s => document.querySelector(s), box = $('#view-computer'), tab = $('#tab-computer'), bar = $('[data-for=computer]');
  let now = { device: null }, seen = '';
  const empty = '<p class="note">With the ESP32-S3, a sketch can be a keyboard or a mouse for a computer. Here you see what the computer gets. It is not your real computer: nothing happens there. The example "USB keyboard and mouse" shows how.</p>';
  function draw() {
    const { device, text = '', at = 0, all, keys = [], held = [], lights = {}, pointer, ink = [], volume, mute, plays, pad } = now, used = 'text' in now;
    if (!box.innerHTML || used !== !!box.querySelector('.desk')) {
      box.innerHTML = used ? `<div class="desk"><div class="write" role="textbox" aria-readonly="true" aria-multiline="true" aria-label="Text that the board has written" tabindex="0"></div>
        <svg class="draws" viewBox="0 0 960 540" role="img"><path class="ink"/><g class="pointer"><path d="M0 0v52l13-11 9 21 11-5-9-20h17z"/></g></svg>
        <div class="info"><p class="who"></p>
        <p><small>Now down</small> <b class="held"></b></p><p><small>Last keys</small> <span class="last"></span></p><p class="music"></p><p class="pad" hidden></p></div></div>` : empty;
    }
    for (const b of bar.children) { if (b.dataset.lock) b.setAttribute('aria-pressed', !!lights[b.dataset.lock]); b.disabled = !(b.dataset.lock ? device : used); }
    if (!used) return;
    const get = s => box.querySelector(s), write = get('.write'), bottom = write.scrollHeight - write.scrollTop - write.clientHeight < 40;
    write.innerHTML = all ? `<mark>${esc(text)}</mark>` : `${esc(text.slice(0, at))}<i></i>${esc(text.slice(at))}`;
    if (bottom) write.scrollTop = write.scrollHeight;
    get('.ink').setAttribute('d', ink.map(s => { const n = s.split(' '); return `M${n[0]} ${n[1]}${n.length > 2 ? `L${n.slice(2).join(' ')}` : 'h.1'}`; }).join(''));
    get('.pointer').toggleAttribute('hidden', !pointer); get('.pointer').style.display = pointer ? '' : 'none';
    if (pointer) { get('.pointer').setAttribute('transform', `translate(${pointer.x} ${pointer.y})`); get('.pointer').classList.toggle('pressed', pointer.down.length > 0); }
    get('.draws').setAttribute('aria-label', pointer ? `Mouse pointer at ${pointer.x}, ${pointer.y}. Buttons down: ${pointer.down.join(', ') || 'none'}. Left clicks: ${pointer.clicks[0]}, right clicks: ${pointer.clicks[1]}, wheel: ${pointer.wheel}` : 'The board has not moved the mouse');
    get('.who').innerHTML = device ? `<b>${esc(device.name)}</b> is connected` : 'The board is not connected';
    get('.held').textContent = [...held, ...(pointer?.down || []).map(b => `${b} mouse button`)].join(' + ') || '–';
    get('.last').textContent = keys.slice(-4).join(', ') || '–';
    get('.music').innerHTML = `<small>Sound</small> ${mute ? 'off' : `${volume} %`}, music ${plays ? 'plays' : 'stopped'}${pointer ? ` <span><small>Wheel</small> ${pointer.wheel}</span> <span><small>Clicks</small> ${pointer.clicks[0]} left, ${pointer.clicks[1]} right</span>` : ''}`;
    get('.pad').hidden = !pad;
    if (pad) get('.pad').textContent = `Game controller: left stick ${pad.left.join(', ')} · right stick ${pad.right.join(', ')} · cross ${hats[pad.hat] || 'middle'} · buttons ${pad.buttons.map(n => n + 1).join(', ') || 'none'}`;
  }
  bar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.lock) ask({ what: 'lock', key: b.dataset.lock }); else if ('wipe' in b.dataset) ask({ what: 'clear' }); });
  draw();
  return {
    /** Only a board with this USB port has the tab. */
    board(has) { tab.hidden = !has; return has; },
    /** news: show the point at the tab, because something happened there for the first time */
    state(view, news) { const key = JSON.stringify(view); if (key === seen) return; seen = key; if (view.device && !now.device) news(); now = view; draw(); }
  };
}
