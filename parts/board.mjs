import { text } from './shared.mjs';
// DOIT ESP32 DEVKIT V1 with 30 pins, antenna at the top. Names as printed on the board.
const left = ['EN', 'VP', 'VN', 'D34', 'D35', 'D32', 'D33', 'D25', 'D26', 'D27', 'D14', 'D12', 'D13', 'GND.1', 'VIN'];
const right = ['D23', 'D22', 'TX0', 'RX0', 'D21', 'D19', 'D18', 'D5', 'TX2', 'RX2', 'D4', 'D2', 'D15', 'GND.2', '3V3'];
const special = { VP: 36, VN: 39, TX0: 1, RX0: 3, TX2: 17, RX2: 16 };
export const gpioOf = name => special[name] ?? (/^D\d+$/.test(name) ? Number(name.slice(1)) : null);
const pins = {};
const top = 62, step = 27, width = 250;
left.forEach((n, i) => { pins[n] = { x: 12, y: top + i * step, side: 'left', label: n.split('.')[0] }; });
right.forEach((n, i) => { pins[n] = { x: width - 12, y: top + i * step, side: 'right', label: n.split('.')[0] }; });
pins.D0 = { x: 162, y: 402, side: 'right', label: 'D0', hidden: true };   // only the BOOT button is on this pin

/** Real hardware mode: how the flash memory of 4 MB is shared between the program and its files. The names are from the menu "Partition Scheme" of
 *  the Arduino IDE. Behind them: the table of the ESP32 package, and the most bytes for the program. */
export const schemes = {
  'Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS)': ['default', 0x140000],
  'Default 4MB with ffat (1.2MB APP/1.5MB FATFS)': ['default_ffat', 0x140000],
  'Minimal SPIFFS (1.9MB APP with OTA/128KB SPIFFS)': ['min_spiffs', 0x1E0000],
  'No OTA (2MB APP/2MB SPIFFS)': ['no_ota', 0x200000],
  'Huge APP (3MB No OTA/1MB SPIFFS)': ['huge_app', 0x300000]
};

export default {
  type: 'board', label: 'ESP32 DevKit V1', group: null, size: [width, 482], pins, props: { scheme: { label: 'Partition Scheme', options: Object.keys(schemes) } }, input: { boot: false },
  solve(c, p) {
    const plus = p.volts ?? 3.3;   // less with an empty battery, see server/faults.mjs
    c.resistor('GND.1', 'GND.2', 0.01);
    c.source('3V3', 'GND.1', plus, 0.2);
    c.source('VIN', 'GND.1', p.volts ? plus + 0.5 : 5, 0.3);
    c.source('EN', 'GND.1', plus, 10000);
    c.source('D0', 'GND.1', plus, 10000);
    if (p.input.boot) c.resistor('D0', 'GND.1', 0.1);
    for (const [name] of Object.entries(pins)) {
      const n = gpioOf(name), io = n === null ? null : p.gpio[n];
      if (!io) continue;
      if (io.volts !== undefined) c.source(name, 'GND.1', io.volts, 50);
      else if (io.drive !== null) c.source(name, 'GND.1', io.drive ? plus : 0, 25);
      else if (io.pull === 'up') c.source(name, 'GND.1', plus, 45000);
      else if (io.pull === 'down') c.resistor(name, 'GND.1', 45000);
      c.probe(name);
    }
    if (p.gpio[2]) c.diode('led', 'D2', 'GND.1', 2.7, 1000);  // the blue light on the board
  },
  measure(c, p) { return { led: p.gpio[2] && p.gpio[2].drive !== null ? c.current('led') * 1000 : 0 }; },
  view: (m, p) => ({ led: Math.min(1, Math.sqrt(Math.max(0, m.led) / 0.55)) }),
  draw: () => `<rect x="6" y="14" width="${width - 12}" height="462" rx="12" fill="#17262e"/>
    <rect x="62" y="0" width="126" height="150" rx="4" fill="#0f191f"/><path d="M76 34V12h20v18h16V12h20v18h16V12h22v22" fill="none" stroke="#c8a951" stroke-width="4"/>
    <rect x="68" y="42" width="114" height="104" rx="3" fill="#c3cacc"/><rect x="72" y="46" width="106" height="96" rx="2" fill="#d7dddd"/>${text(125, 92, 'ESP32', { class: 'part-text board-name' })}${text(125, 114, 'simulated', { class: 'part-text small' })}
    <rect x="98" y="238" width="54" height="54" rx="3" fill="#0b1216" transform="rotate(45 125 265)"/>
    <circle cx="104" cy="336" r="6" fill="#e5322d"/>${text(104, 358, 'power', { class: 'part-text light small' })}<circle cx="146" cy="336" r="20" class="glow" fill="#3f8cff" data-id="glow"/><circle cx="146" cy="336" r="6" fill="#21466f" data-id="led"/>${text(146, 358, 'D2', { class: 'part-text light small' })}
    <g data-action="restart" role="button" tabindex="0" aria-label="EN button: restart the board"><rect x="72" y="386" width="32" height="32" rx="4" fill="#c3cacc"/><circle cx="88" cy="402" r="9" fill="#2c3438"/></g>${text(88, 436, 'EN', { class: 'part-text light small' })}
    <g data-hold="boot" role="button" tabindex="0" aria-label="BOOT button: press"><rect x="146" y="386" width="32" height="32" rx="4" fill="#c3cacc"/><circle cx="162" cy="402" r="9" fill="#2c3438"/></g>${text(162, 436, 'BOOT', { class: 'part-text light small' })}
    <rect x="100" y="446" width="50" height="34" rx="4" fill="#c3cacc"/>
    ${Object.entries(pins).filter(([, q]) => !q.hidden).map(([n, q]) => `<circle cx="${q.x}" cy="${q.y}" r="6.5" class="pad" data-level="${n}"/>${text(q.side === 'left' ? 25 : width - 25, q.y + 5, q.label, { anchor: q.side === 'left' ? 'start' : 'end', class: 'part-text light pin-name' })}`).join('')}`,
  update(root, p) {
    const light = p.view.led || 0;
    root.querySelector('[data-id=led]').setAttribute('fill', light > 0.05 ? '#8fc1ff' : '#21466f');
    root.querySelector('[data-id=glow]').style.opacity = light * 0.75;
    for (const pad of root.querySelectorAll('[data-level]')) pad.dataset.state = p.levels?.[pad.dataset.level] ?? '';
  }
};
