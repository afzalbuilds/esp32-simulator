// The window "Send the sketch over Wi-Fi": to a board whose sketch uses ArduinoOTA. See server/ota.mjs.
const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** api: a request to the server. sketch(): { name, files, circuit }. problems(list): errors of the compiler. */
export function makeSend({ api, sketch, problems }) {
  const dialog = $('#send-window'), to = $('#send-to'), key = $('#send-password'), text = $('#send-text'), go = $('#send-go');
  let boards = [], busy = false, looking;
  const say = (words, bad = false) => { text.textContent = words; text.classList.toggle('bad', bad); };
  /** Without ArduinoOTA in the new sketch, the board cannot get the next one this way. */
  const note = () => Object.values(sketch().files).some(t => /ArduinoOTA/.test(t)) ? '' : 'This sketch does not use ArduinoOTA. So the board cannot get the next one over Wi-Fi.';
  const chosen = () => boards.find(b => b.ip === to.value);
  function show() { const b = chosen(); $('#send-key').hidden = !b?.locked; to.disabled = busy || !boards.length; go.disabled = busy || !b; }
  async function look() {
    if (busy) return;
    const { boards: list } = await api('waiting').catch(() => ({ boards: [] })), was = to.value;
    if (JSON.stringify(list) !== JSON.stringify(boards) || !to.options.length) {
      if (!boards.length && list.length && !text.classList.contains('done') && !text.classList.contains('bad')) say(note());
      boards = list;
      to.innerHTML = boards.map(b => `<option value="${esc(b.ip)}">${esc(b.host)} (${esc(b.ip)})${b.own ? ', this window' : ''}</option>`).join('') || '<option value="">No board waits for a sketch</option>';
      if (boards.some(b => b.ip === was)) to.value = was;
      if (!boards.length && !text.classList.contains('done')) say('Start a sketch with ArduinoOTA first, for example "A sketch over Wi-Fi". When it is in the Wi-Fi, the board appears here.');
    }
    show();
  }
  async function send() {
    const b = chosen();
    if (!b || busy) return;
    busy = true; text.classList.remove('done'); show(); say(`Building the sketch and sending it to ${b.host}…`);
    try {
      const r = await api('sendSketch', { ...sketch(), ip: b.ip, password: key.value });
      if (r.errors) { problems(r.errors); say('The sketch has an error. See below the code.', true); }
      else { say(`${b.host} has the new sketch and starts it.`); text.classList.add('done'); }
    } catch (e) { say(e.message, true); }
    busy = false; boards = []; to.innerHTML = ''; await look();
  }
  to.addEventListener('change', show);
  go.addEventListener('click', send);
  $('#send-form').addEventListener('submit', e => { e.preventDefault(); send(); });
  $('#send-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => clearInterval(looking));
  return () => { boards = []; to.innerHTML = ''; text.classList.remove('done'); say(''); show(); dialog.showModal(); look(); clearInterval(looking); looking = setInterval(look, 1000); };
}
