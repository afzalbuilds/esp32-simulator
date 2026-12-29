import { press, text } from '../shared.mjs';
// The "Cheap Yellow Display": an ESP32 with a touch display, a slot for a memory card, a light sensor, an RGB light and a socket for a speaker on one board, 86 x 50 mm.
// Pins: the circuit diagram of the maker, https://github.com/witnessmenow/ESP32-Cheap-Yellow-Display/tree/main/OriginalDocumentation, and PINS.md of the same project, which compared
// it with real boards: the third pin of CN1 is GPIO 22 there, and not connected in the diagram.
// The sockets, the buttons, the RGB light and the slot are on the back of the real board. Here they look out from behind it, at their true places along the edge. Drawn by us, in the look of this simulator.
const width = 725, height = 523, top = 38, bottom = 455;   // 8.33 points are a millimeter. The board itself goes from "top" to "bottom", and what is behind it looks out there
/** Words that stay readable in every position: from the left to the right, or upward. way: as they are drawn, 0 or -90. */
const words = quarters => (x, y, s, kind = 'small', way = 0) => `<g transform="translate(${x} ${y}) rotate(${way + ([90, 180].includes((quarters * 90 + way + 360) % 360) ? 180 : 0)})">${text(0, 5, s, { class: `part-text ${kind}` })}</g>`;
const socket = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="#f6f3ea" stroke="#a9a390" stroke-width="2"/>`;
const pairs = (names, value) => Object.fromEntries(names.split(' ').map((name, i) => [name, value(i, name)]));
/** What a sketch can use for the board "ESP32-2432S028R CYD" of the Arduino IDE. */
const defines = {
  ...pairs('CYD_TP_IRQ CYD_TP_MOSI CYD_TP_MISO CYD_TP_CLK CYD_TP_CS CYD_TP_DIN CYD_TP_OUT', i => [36, 32, 39, 25, 33, 32, 32][i]), CYD_TP_SPI_BUS: 'VSPI',
  ...pairs('CYD_TFT_DC CYD_TFT_MISO CYD_TFT_MOSI CYD_TFT_SCK CYD_TFT_CS CYD_TFT_RS CYD_TFT_SDO CYD_TFT_SDI CYD_TFT_BL', i => [2, 12, 13, 14, 15, 2, 12, 13, 21][i]), CYD_TFT_SPI_BUS: 'HSPI',
  ...pairs('CYD_TFT_WIDTH CYD_TFT_HEIGHT CYD_SCREEN_WIDTH CYD_SCREEN_HEIGHT', i => [320, 240][i % 2]),
  ...pairs('CYD_SD_SS CYD_SD_MOSI CYD_SD_MISO CYD_SD_SCK', i => [5, 23, 19, 18][i]), CYD_SD_SPI_BUS: 'VSPI',
  ...pairs('CYD_LED_RED CYD_LED_GREEN CYD_LED_BLUE CYD_AUDIO_OUT CYD_USER_BUTTON CYD_LDR', i => [4, 16, 17, 26, 0, 34][i]),
  'CYD_TFT_BL_ENABLE()': 'pinMode(21,OUTPUT)', ...pairs('CYD_TFT_BL_OFF() CYD_TFT_BL_ON()', i => `digitalWrite(21,${i})`),
  ...Object.fromEntries(Object.entries({ RED: [4], GREEN: [16], BLUE: [17], RGB: [4, 16, 17], WHITE: [4, 16, 17] }).flatMap(([name, pins]) => ['ON', 'OFF'].map((way, level) => [`CYD_LED_${name}_${way}()`, `(${pins.map(n => `digitalWrite(${n},${level})`).join(',')})`])))
};
export default {
  name: 'Cheap Yellow Display (ESP32-2432S028R)', inShort: 'Touch display, light sensor and card slot on the board. Few free pins.', maker: 'many makers', chip: 'esp32', arduino: 'jczn_2432s028r', macro: 'ESP32_2432S028R', flash: 4, psram: 0,
  sockets: [{ side: 'bottom', x: 216, y: 509, pins: 'GND.1 IO22.1=22 IO27=27 3V3' }, { side: 'bottom', x: 83, y: 509, pins: 'GND.2 IO35=35 IO22.2=22 IO21=21' }, { side: 'right', x: 707, y: 116, gap: 22, pins: 'VIN TX=1 RX=3 GND.3' }, { side: 'top', x: 476, y: 20, pins: 'SPEAK.1 SPEAK.2' }],
  prints: { '3V3': '3.3V', SPEAK: '' }, positions: true, above: 44, dark: true,
  hidden: Object.fromEntries('0 2 4 5 12 13 14 15 16 17 18 19 23 25 26 32 33 34 36 39'.split(' ').map(n => [`IO${n}`, { gpio: +n, x: 0, y: 0 }])),
  names: 'TX=1 RX=3 SDA=21 SCL=22 SS=5 MOSI=23 MISO=19 SCK=18 D21=21 D22=22 D27=27 D35=35 A6=34 A17=27 T7=27', defines,
  better: { SDA: 27, SCL: 22 }, pulls: { 5: 10000, 19: 10000, 23: 10000, 27: 10000 }, uses: { 21: 'the light of the display', SPEAK: 'for a small speaker. The sound comes from GPIO 26' },
  led: null, trio: { red: 4, green: 16, blue: 17, volts: [1.8, 2.6, 2.7], ohms: 1000, ready: true }, boot: 0,
  carries: [
    { id: 'display', type: 'display', at: 'translate(94 426) rotate(-90) scale(1.5)', resets: true, pins: { vcc: '3V3', gnd: 'GND.1', cs: 'IO15', dc: 'IO2', sck: 'IO14', mosi: 'IO13', miso: 'IO12', led: 'IO21', tirq: 'IO36', tcs: 'IO33', tclk: 'IO25', tdin: 'IO32', tdo: 'IO39' } },
    { id: 'light', type: 'photocell', above: 'translate(4 0)', pins: { vcc: '3V3', gnd: 'GND.1', out: 'IO34' } },
    { id: 'card', type: 'sd', pins: { vcc: '3V3', gnd: 'GND.1', cs: 'IO5', sck: 'IO18', miso: 'IO19', mosi: 'IO23' } },
    { id: 'speaker', type: 'amplifier', pins: { in: 'IO26', a: 'SPEAK.1', b: 'SPEAK.2', gnd: 'GND.1' } }
  ],
  notes: ['The display (ILI9341, 240x320) has its own SPI bus: SCK 14, MOSI 13, MISO 12, CS 15, DC 2. Its light is GPIO 21: HIGH is on. In the sketch, its reset pin is -1.',
    'The touch panel (XPT2046) hangs on other pins: CLK 25, DIN 32, OUT 39, CS 33, IRQ 36. So it needs a second SPIClass, for example touchBus.begin(25, 39, 32, 33).',
    'The memory card: SD.begin(5). Three lights in one: 4 is red, 16 green and 17 blue, on at LOW. The light sensor is GPIO 34: a lower number is more light. The sound for the socket SPEAK is GPIO 26: tone(26, 440).',
    'Free pins: IO22 and IO27, and IO35 for reading only. For I2C take the socket CN1 and Wire.begin(27, 22), because GPIO 21 is the light of the display.',
    'In the Arduino IDE, the board is called "ESP32-2432S028R CYD". Many guides choose "ESP32 Dev Module". That works, too.'],
  width, height,
  draw(quarters = 0) {
    const say = words(quarters), cap = (what, name, about, x, w) => press(what, about, `<rect x="${x}" y="2" width="${w}" height="46" rx="6" fill="#c3cacc" stroke="#7d888c" stroke-width="2"/>`) + say(x + w / 2, 21, name);
    return `${cap({ action: 'restart' }, 'RST', 'Button RST: restart the board', 58, 42)}${cap({ hold: 'boot' }, 'BOOT', 'Button BOOT: press', 104, 52)}
    ${socket(454, 2, 71, 60)}${socket(61, bottom - 20, 125, 86)}${socket(194, bottom - 20, 125, 86)}<rect x="686" y="291" width="38" height="60" rx="5" fill="#b9c1c4"/><rect x="372" y="${bottom - 20}" width="90" height="50" rx="5" fill="#22282b"/>${say(417, bottom + 15, 'SD card', 'light small')}
    <rect x="0" y="${top}" width="717" height="${bottom - top}" rx="16" fill="#efb526"/><rect x="0" y="171" width="68" height="150" fill="#15191b"/><path d="M14 180h40v18H14v18h40v18H14v18h40v18H14v18h40v18" fill="none" stroke="#c8a951" stroke-width="4"/>
    ${[[33, 71], [33, 422], [684, 71], [684, 422]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="15" fill="#d9c27c"/><circle cx="${x}" cy="${y}" r="10" fill="var(--mat)"/>`).join('')}
    <rect x="18" y="338" width="36" height="28" rx="3" fill="#f4f1e6"/><path d="M24 345h24q3 0 3 3.500t-3 3.500H27q-3 0-3 3.500t3 3.500h22" fill="none" stroke="#b0532c" stroke-width="3"/>${say(36, 381, 'light')}
    <rect x="75" y="${top}" width="575" height="${bottom - top}" rx="4" fill="#cdd3d0"/><rect x="83" y="46" width="559" height="401" fill="#0b1114"/>
    ${say(598, 246, 'ESP32-2432S028R', 'light strong', -90)}${say(622, 246, 'simulated', 'light small', -90)}
    ${say(489, 56, 'SPEAK', 'light small')}${say(123, 437, 'P3', 'light small')}${say(256, 437, 'CN1', 'light small')}${socket(690, 98, 33, 117)}${say(686, 230, 'P1', 'small strong')}
    <circle cx="345" cy="${bottom + 17}" r="34" class="glow" data-id="rgb-glow"/><rect x="333" y="${bottom + 5}" width="24" height="24" rx="3" fill="#e8ebe8" stroke="#8d989c"/><circle cx="345" cy="${bottom + 17}" r="8" fill="#c9cfcc" data-id="rgb"/>${say(345, bottom + 44, 'RGB')}`;
  }
};
