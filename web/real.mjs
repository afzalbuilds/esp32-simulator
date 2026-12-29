// The switch "Real hardware" in the header, and the window that says what this mode needs and gets it.
import { esc } from '/parts/shared.mjs';

const $ = s => document.querySelector(s), size = n => n < 1e8 ? `${(n / 1e6).toFixed(1)} MB` : n < 1e9 ? `${Math.round(n / 1e6)} MB` : `${(n / 1e9).toFixed(1)} GB`;

/** sim: { api, hint, changed(), board(): the one of the project, refuse(): why this mode cannot run it, or '' } */
export function makeReal(sim) {
  const box = $('#real'), usual = $('#quick'), label = $('#real-now'), window_ = $('#real-window'), get = $('#real-get'), close = $('#real-close'), bar = $('#real-bar');
  let now = null, busy = false, seen = false;
  const chip = () => sim.board().chipId, state = more => sim.api('real', { chip: chip(), ...more });   // every chip needs other files
  function draw() {
    const { work } = now;
    label.textContent = work ? `${Math.round(work.share * 100)} %` : '';
    $('#real-list').innerHTML = now.pieces.map(p => `<li${p.have ? ' class="there"' : ''}><b>${esc(p.name)}</b><span>${p.have === 'ide' ? 'from your Arduino IDE' : p.have ? 'is there' : size(p.size)}</span><small>${esc(p.what)}${p.have ? '' : ` From ${esc(p.from)}. License: ${esc(p.license)}`}</small></li>`).join('');
    $('#real-sum').textContent = !now.system ? 'There are no ready programs for this kind of computer.' : `Download: ${size(now.size)}. It needs ${size(now.disk)} on the disk, in the folder ${now.short && now.pieces.some(p => p.id === 'package' && !p.have) ? `${now.short}, because Windows does not allow longer paths` : '"engine" of the simulator'}. This is necessary only once.`;
    bar.hidden = !work; bar.value = work ? work.share : 0;
    $('#real-text').textContent = work ? work.text : now.trouble;
    $('#real-text').className = work ? '' : 'bad';
    get.textContent = work ? 'Stop' : now.trouble ? 'Try again' : `Download ${size(now.size)}`; get.className = work ? 'quiet' : 'go'; get.disabled = !now.system;
    close.textContent = work ? 'Go on in the background' : 'Not now';
  }
  /** News from the server, while it downloads and unpacks. */
  function show(news) {
    if (news.chip !== chip()) return state().then(now => now.chip === chip() && show(now), () => {});   // it was for the board of another window
    const worked = now?.work, open = window_.open;
    now = news;
    if (now.ready && worked) {
      window_.close();
      if (open) turn(true);
      sim.hint(open ? 'Real hardware mode is ready. Press Start.' : 'Real hardware mode is ready. You can choose it now.');
    }
    draw();
  }
  function turn(on) { (on ? box : usual).checked = true; sim.changed(); }
  async function ask() {
    if (sim.refuse()) return sim.hint(`${sim.refuse()} Use the usual way for this board.`);
    try { now = await state(); } catch (e) { return sim.hint(e.message); }
    draw();
    if (now.ready) {
      turn(true);
      sim.hint(now.version === now.tested ? 'Real hardware mode is on. The next Start makes the real firmware. The first time needs up to a minute.' : `Real hardware mode is on. It was tested with version ${now.tested} of the ESP32 package. Your Arduino IDE has version ${now.version}, so some things may not work.`);
    } else if (!window_.open) window_.showModal();
  }
  usual.addEventListener('change', () => sim.changed());
  box.addEventListener('change', () => { usual.checked = true; ask(); });   // it goes on only when everything is there
  get.addEventListener('click', () => state({ do: now.work ? 'stop' : 'install' }).then(show, e => sim.hint(e.message)));
  close.addEventListener('click', () => window_.close());
  return {
    on: () => box.checked, show, ask,
    /** Another board came into the circuit. Its chip may need more files. */
    async fit() {
      if (!box.checked) return;
      const why = sim.refuse() || (await state().then(s => s.ready, () => true) ? '' : `Real hardware mode needs more files for the ${sim.board().chip.name}. Choose it again to see them.`);
      if (why && box.checked) { turn(false); sim.hint(`${why} So this mode is off now.`); }
    },
    /** The page watches the board of somebody else, who chooses the mode. */
    follow(on) { if (on !== seen) turn(seen = on); },
    /** The mode of a sketch that runs cannot change. */
    lock(yes) { if (yes === busy) return; busy = yes; $('#modes').disabled = yes; $('#modes').title = yes ? 'Press Stop first' : ''; }
  };
}
