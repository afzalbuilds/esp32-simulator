// What the chips can do. The page, the server, the running sketch and the tests ask here, so each fact stands in one place only.
// Sources: the datasheets of Espressif, and the "GPIO", "ADC", "LEDC" and "Sleep Modes" pages of its programming guide,
// https://docs.espressif.com/projects/esp-idf/en/stable/ (a page for each chip). "0-5 7" means the GPIO numbers 0 to 5 and 7.
//
//   model, revision    what ESP.getChipModel() and ESP.getChipRevision() say
//   cores, mhz         processor cores, and the speeds that setCpuFrequencyMhz() accepts. The first one is the usual speed
//   gpio               all pins of the chip. readOnly: inputs only. flash: they belong to the memory chip. usb: they belong to the USB socket
//   open               pins that a sketch can read without pinMode(). The others give LOW then. Not known here for the first ESP32: there every pin shows its level
//   adc1, adc2         analog inputs. adc2: { pins, why }, why: when they do not work. "wifi": while Wi-Fi is on, "never": Espressif says so
//   touch              the pins T0, T1 ... "-" is a number without a pin. touchUp: the value of a touched pin is higher, not lower
//   dac                real analog outputs
//   uart               [RX, TX] of Serial0, Serial1 ... when a sketch does not name pins
//   i2c, rmt, counters, timers   how many of them there are. rmt: channels that send. ledc: [channels, most bits, MHz of its clock]
//   spi                { number: the number of the bus SPI, count: numbers below this one exist, other: the usual pins SCK MISO MOSI SS of the other bus }
//   slow               a serial port and an I2C bus that work only at these pins: they belong to the small second processor for the time of sleep
//   wake               the pins that end a deep sleep: ext0, ext1, or gpio (esp_deep_sleep_enable_gpio_wakeup). ext1Low: does it need "all" pins LOW, or "any" of them.
//                      ext1Each: each pin has a level of its own
//   boot               this pin must be HIGH at the start, or the chip waits for a new program. start: the other pins that the chip reads at the start
//   heap               invented, but typical: getHeapSize, getFreeHeap, getMinFreeHeap, getMaxAllocHeap
//   real               real hardware mode has this chip, too. See docs/REAL-HARDWARE.md
export const chips = {
  esp32: {
    name: 'ESP32', model: 'ESP32 (simulated)', revision: 3, cores: 2, mhz: [240, 160, 80, 40, 20, 10], arch: 'xtensa',
    gpio: '0-19 21-23 25-27 32-36 39', readOnly: '34-39', flash: '6-11', usb: '',
    adc1: '32-39', adc2: { pins: '0 2 4 12-15 25-27', why: 'wifi' }, touch: '4 0 2 15 13 12 14 27 33 32', touchUp: false, dac: '25 26',
    uart: [[3, 1], [26, 27], [4, 25]], i2c: 2, spi: { number: 3, count: 4, other: '14 12 13 15' }, ledc: [16, 20, 80], rmt: 8, counters: 8, timers: 4,
    wake: { ext0: '0 2 4 12-15 25-27 32-39', ext1: '0 2 4 12-15 25-27 32-39', ext1Low: 'all', touch: true }, classic: true,
    boot: 0, start: '2 5 12 15', heap: [320000, 240000, 230000, 110000], real: true
  },
  esp32c3: {
    name: 'ESP32-C3', model: 'ESP32-C3', revision: 4, cores: 1, mhz: [160, 80, 40, 20, 10], arch: 'riscv',
    gpio: '0-21', readOnly: '', flash: '12-17', usb: '18 19', open: '2-10 12-17 20 21',
    adc1: '0-4', adc2: { pins: '5', why: 'never' }, touch: '', touchUp: false, dac: '',
    uart: [[20, 21], [18, 19]], i2c: 1, spi: { number: 0, count: 1 }, ledc: [6, 14, 40], rmt: 2, counters: 0, timers: 2,
    wake: { gpio: '0-5' }, classic: false,
    boot: 9, start: '2 8', heap: [310000, 280000, 275000, 260000], real: true
  },
  esp32s3: {
    name: 'ESP32-S3', model: 'ESP32-S3', revision: 2, cores: 2, mhz: [240, 160, 80, 40, 20, 10], arch: 'xtensa',
    gpio: '0-21 26-48', readOnly: '', flash: '26-32', usb: '19 20', open: '0-3 9-14 17 18 26-48',
    adc1: '1-10', adc2: { pins: '11-20', why: 'wifi' }, touch: '- 1-14', touchUp: true, dac: '',
    uart: [[44, 43], [15, 16], [19, 20]], i2c: 2, spi: { number: 0, count: 2 }, ledc: [8, 14, 40], rmt: 4, counters: 4, timers: 4,
    wake: { ext0: '0-21', ext1: '0-21', ext1Low: 'any', touch: true }, classic: false,
    boot: 0, start: '3 45 46', heap: [385000, 345000, 340000, 300000], real: true
  },
  esp32c6: {
    name: 'ESP32-C6', model: 'ESP32-C6', revision: 1, cores: 1, mhz: [160, 80, 40, 20, 10], arch: 'riscv',
    gpio: '0-30', readOnly: '', flash: '24-30', usb: '12 13', open: '2-30',
    adc1: '0-6', adc2: null, touch: '', touchUp: false, dac: '',
    uart: [[17, 16], [4, 5], [4, 5]], i2c: 2, slow: { uart: 2, i2c: 1, sda: 6, scl: 7 }, spi: { number: 0, count: 1 }, ledc: [6, 20, 40], rmt: 2, counters: 4, timers: 2,
    wake: { ext1: '0-7', ext1Low: 'any', ext1Each: true, gpio: '0-7' }, classic: false,
    boot: 9, start: '4 5 8 15', heap: [440000, 410000, 405000, 390000], real: true
  }
};

/** "0-5 7" → [0, 1, 2, 3, 4, 5, 7]. "-" → -1 */
export const range = (text = '') => text.split(' ').filter(Boolean).flatMap(t => { if (t === '-') return [-1]; const [a, b = a] = t.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
