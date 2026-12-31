// Real hardware mode: the button "Port" in the header, and its window. With a port, other programs on this computer can upload a sketch to the
// simulated board, as if it was on a USB cable. It is off until somebody switches it on here. See server/real/port.mjs and docs/UPLOAD.md.
const $ = s => document.querySelector(s);

const broken = 'The upload did not come to its end. The board waits for the next one. Press EN on the board to start what is in its memory, or Stop and Start for your sketch.';

/** sim: { api, hint, over, folder(), changed() }. over: takes a hint away. */
export function makePort(sim) {
  const button = $('#port'), window_ = $('#port-window'), box = $('#port-on'), ide = $('#port-ide');
  let mode = false, now = null, place = null, trouble = '', busy = false, asking = false;
  const words = () => trouble || (!now ? 'Off. No other program can reach this board.' : now.upload === 'runs' ? 'On. A program uploads a sketch.' : now.upload ? 'On. The board waits for an upload. EN on the board ends that.' : now.used ? 'On. A program is connected.' : 'On. No program is connected.');
  function draw() {
    button.hidden = !mode; button.className = `dark${now ? ' on' : ''}`;
    button.setAttribute('aria-label', `Port of the board: ${now ? 'on' : 'off'}`);
    if (!busy) box.checked = !!now;
    $('#port-address').value = now?.address || ''; $('#port-copy').disabled = !now;
    $('#port-now').textContent = words(); $('#port-now').className = trouble ? 'bad' : '';
    if (!place) return;
    $('#port-folder').textContent = place.folder; $('#port-name').textContent = place.name;
    $('#port-steps').hidden = !place.there; $('#port-why').hidden = place.there;
    $('#port-trouble').textContent = place.trouble;
    ide.textContent = place.there ? 'Remove it from the Arduino IDE' : 'Add it to the Arduino IDE'; ide.className = place.there ? 'quiet' : 'go';
  }
  /** News from the server: { address, used, upload: '', 'runs' or 'waits' }, or null when the port is off. */
  function show(state) {
    if (JSON.stringify(state) === JSON.stringify(now)) return;
    if (now?.upload === 'runs' && state?.upload === 'waits') sim.hint(broken); else if (state?.upload !== 'waits') sim.over(broken);
    now = state; if (now) trouble = '';
    draw(); sim.changed();
  }
  /** While the server works, the controls do nothing. They are not switched off, or the keyboard would lose its place. */
  async function set(on) {
    busy = true;
    try { const r = await sim.api('port', { on, folder: sim.folder() }); trouble = ''; show(on ? r : null); } catch (e) { trouble = e.message; if (!window_.open) sim.hint(e.message); }
    busy = false; draw();
    if (now) sessionStorage.setItem('port', 'on'); else sessionStorage.removeItem('port');   // when this window is loaded again, the port goes on again
  }
  const ask = what => { asking = true; sim.api('ide', what ? { do: what } : {}).then(r => { place = r; }, e => sim.hint(e.message)).then(() => { asking = false; draw(); }); };
  button.addEventListener('click', () => { trouble = ''; draw(); ask(); window_.showModal(); });
  box.addEventListener('change', () => { if (busy) box.checked = !box.checked; else set(box.checked); });
  $('#port-copy').addEventListener('click', async () => {
    const field = $('#port-address'), done = await navigator.clipboard?.writeText(field.value).then(() => true, () => false);
    if (!done) field.select();   // then the keys for "copy" do it
    $('#port-copy').textContent = done ? 'Copied' : 'Copy'; setTimeout(() => { $('#port-copy').textContent = 'Copy'; }, 1500);
  });
  ide.addEventListener('click', () => { if (!asking) ask(place?.there ? 'remove' : 'add'); });
  $('#port-close').addEventListener('click', () => window_.close());
  return {
    show,
    /** For the word beside the light in the header. */
    get upload() { return now?.upload || ''; },
    /** Real hardware mode goes on or off. Without it, there is no port. */
    mode(on) {
      if (on === mode) return;
      mode = on; draw();
      if (!on && now) set(false); else if (on && sessionStorage.getItem('port')) set(true);
    },
    /** The window shows another project now, and an upload goes into the memory of that one. */
    project() { if (now) set(true); }
  };
}
