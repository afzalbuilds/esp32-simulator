import { press, text } from '../shared.mjs';
// A very small and cheap board (22.5 x 18 mm) that many makers sell. The pins, the light and the buttons are the same on most of them.
// Pins and circuit diagram: https://www.nologo.tech/product/esp32/esp32c3/esp32c3supermini/esp32C3SuperMini.html (its picture of the pins shows the back of the board).
// The light sits between 3.3 V and GPIO 8 with 5.1 kΩ, so it is on at LOW. Drawn by us, in the look of this simulator.
const width = 200, height = 292, word = { class: 'part-text light small' };
const button = (what, name, label, x) => press(what, label, `<rect x="${x - 14}" y="86" width="28" height="24" rx="4" fill="#d7dddd" stroke="#8d989c"/><circle cx="${x}" cy="98" r="7" fill="#2c3438"/>`) + text(x, 128, name, word);
export default {
  name: 'ESP32-C3 SuperMini', inShort: 'Very small. The Serial Monitor uses the USB socket.', maker: 'many makers', chip: 'esp32c3', arduino: 'nologo_esp32c3_super_mini', macro: 'NOLOGO_ESP32C3_SUPER_MINI', usb: true, flash: 4, psram: 0, schemes: 'default default_ffat no_ota huge_app',
  left: '5 6 7 8 9 10 20 21', right: '5V GND 3V3 4 3 2 1 0', prints: { GND: 'G', '3V3': '3.3' },
  names: 'TX=21 RX=20 SDA=8 SCL=9 SS=7 MOSI=6 MISO=5 SCK=4 A0=0 A1=1 A2=2 A3=3 A4=4 A5=5',
  led: { gpio: 8, on: 0, volts: 2.7, ohms: 5100, colors: ['#21466f', '#8fc1ff'] }, boot: 9,
  width, height, top: 62,
  draw: () => `<rect x="6" y="10" width="${width - 12}" height="${height - 12}" rx="8" fill="#14181b"/>
    <rect x="64" y="0" width="72" height="74" rx="6" fill="#c3cacc"/><rect x="64" y="0" width="72" height="8" rx="4" fill="#9aa5a9"/><path d="M78 30h44" stroke="#9aa5a9" stroke-width="3" stroke-linecap="round"/>
    ${button({ hold: 'boot' }, 'BOOT', 'Button BOOT: press', 78)}${button({ action: 'restart' }, 'RST', 'Button RST: restart the board', 122)}
    <rect x="78" y="146" width="44" height="44" rx="3" fill="#2c3438" transform="rotate(45 100 168)"/>${text(100, 173, 'C3', { class: 'part-text light strong' })}
    <circle cx="148" cy="152" r="18" class="glow" fill="#3f8cff" data-id="glow"/><rect x="141" y="147" width="14" height="10" rx="2" fill="#21466f" data-id="led"/>${text(148, 174, '8', word)}
    ${text(100, 222, 'SuperMini', { class: 'part-text light strong' })}${text(100, 240, 'simulated', word)}<rect x="66" y="254" width="68" height="20" rx="3" fill="#b5594a"/>`,
  notes: ['SDA is also the light LED_BUILTIN, and SCL is also the button BOOT. A display at these pins works, but the light flickers.',
    'With the board "ESP32C3 Dev Module" in the Arduino IDE, set "USB CDC On Boot" to "Enabled". Without it, the Serial Monitor stays empty.']
};
