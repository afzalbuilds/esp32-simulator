// What the chips can do. The page, the server, the running sketch and the tests ask here, so each fact stands in one place only.
// Sources: the datasheets of Espressif, and the "GPIO", "ADC", "LEDC" and "Sleep Modes" pages of its programming guide,
// https://docs.espressif.com/projects/esp-idf/en/stable/ (a page for each chip). "0-5 7" means the GPIO numbers 0 to 5 and 7.
//
//   model, revision    what ESP.getChipModel() and ESP.getChipRevision() say
//   cores, mhz         processor cores, and the speeds that setCpuFrequencyMhz() accepts. The first one is the usual speed. apb: MHz of getApbFrequency()
//   gpio               all pins of the chip. readOnly: inputs only. flash: they belong to the memory chip. usb: they belong to the USB socket
//   open               pins that a sketch can read without pinMode(). The others give LOW then. Not known here for the first ESP32: there every pin shows its level
//   up                 pins that read HIGH before pinMode(), because they start with a pull-up resistor. Measured, only known for the first ESP32
//   adc1, adc2         analog inputs. adc2: { pins, why }, why: when they do not work. "wifi": while Wi-Fi is on, "never": Espressif says so
//   curve              millivolts for the numbers 0, 512, 1024 ... 4096 of analogRead(), at 0, 2.5, 6 and 11 dB: the curve of Espressif with the usual correction of real
//                      chips. The first ESP32 has its own calculation in runtime/src/core.cpp
//   touch              the pins T0, T1 ... "-" is a number without a pin. touchUp: the value of a touched pin is higher, not lower
//   dac                real analog outputs
//   uart               [RX, TX] of Serial0, Serial1 ... when a sketch does not name pins
//   baud               MHz of the clock of the serial ports, up to 250000 baud and above. So the real speed is a little different from the wanted one
//   i2c, rmt, counters, timers   how many of them there are. rmt: channels that send. timerHz: the lowest and the highest frequency for timerBegin().
//                      The clock can be divided by 2 to 65536. Tried on a real first ESP32, and calculated for the others (C6: from the usual 17.5 MHz of its RC clock)
//   i2s, pdm           ports for sound, and if the chip can make numbers out of the bits of a PDM microphone
//   ledc               [channels, most bits, MHz of its clock, different frequencies at the same time]
//   fadeHangs          ledcFade() never comes back with version 3.3.7 of the official package
//   spi                { number: the number of the bus SPI, count: numbers below this one exist, other: the usual pins SCK MISO MOSI SS of the other bus }
//   slow               a serial port and an I2C bus that work only at these pins: they belong to the small second processor for the time of sleep
//   wake               the pins that end a deep sleep: ext0, ext1, or gpio (esp_deep_sleep_enable_gpio_wakeup). ext1Low: does it need "all" pins LOW, or "any" of them.
//                      ext1Each: each pin has a level of its own
//   boot               this pin must be HIGH at the start, or the chip waits for a new program. start: the other pins that the chip reads at the start
//   heap               getHeapSize, getFreeHeap, getMinFreeHeap and getMaxAllocHeap of a small sketch (test/board/probes/chip): the first ESP32 on a real board, the others
//                      in real hardware mode
//   real               real hardware mode has this chip, too. See docs/REAL-HARDWARE.md
//
// Chips of other makers. They have only the fields above that say something about them, and these:
//   core               the package of the Arduino IDE, as in arduino:avr:uno. Without it: esp32:esp32
//   about              speed and memory in words, for the list of boards
//   volts              the voltage of HIGH, when it is not 3.3
//   levels             [the highest voltage that is surely LOW, the lowest one that is surely HIGH]. Between them a pin keeps what it had
//   onlyAnalog         pins that can do nothing else than analogRead()
//   ratio              analogRead() compares with the voltage of the board, and not with a voltage inside of the chip
//   mA                 what one pin can carry, when it is not 40
//   word               how people call a pin of this chip in a message, when it is not "GPIO"
//   pwm, interrupts    the pins for analogWrite() and for attachInterrupt(), when not every pin can do it
//   file               the ending of the program file for a real board, when it is not .bin
export const chips = {
  esp32: {
    name: 'ESP32', model: 'ESP32-D0WD-V3', revision: 301, cores: 2, mhz: [240, 160, 80, 40, 20, 10], apb: 80, arch: 'xtensa',
    gpio: '0-19 21-23 25-27 32-36 39', readOnly: '34-39', flash: '6-11', usb: '', up: '0 5 14 15',
    adc1: '32-39', adc2: { pins: '0 2 4 12-15 25-27', why: 'wifi' }, touch: '4 0 2 15 13 12 14 27 33 32', touchUp: false, dac: '25 26',
    uart: [[3, 1], [26, 27], [4, 25]], i2c: 2, spi: { number: 3, count: 4, other: '14 12 13 15' }, ledc: [16, 20, 80, 8], fadeHangs: true, rmt: 8, counters: 8, i2s: 2, pdm: true, can: [1, 80, 128], timers: 4, timerHz: [1221, 40000000], baud: [1, 80],
    wake: { ext0: '0 2 4 12-15 25-27 32-39', ext1: '0 2 4 12-15 25-27 32-39', ext1Low: 'all', touch: true }, classic: true,
    boot: 0, start: '2 5 12 15', heap: [377700, 333528, 327744, 110580], real: true
  },
  esp32c3: {
    name: 'ESP32-C3', model: 'ESP32-C3', revision: 4, cores: 1, mhz: [160, 80, 40, 20, 10], apb: 80, arch: 'riscv',
    gpio: '0-21', readOnly: '', flash: '12-17', usb: '18 19', open: '2-10 12-17 20 21',
    adc1: '0-4', adc2: { pins: '5', why: 'never' }, touch: '', touchUp: false, dac: '',
    curve: [[0, 108, 215, 322, 429, 536, 642, 748, 853], [0, 143, 286, 429, 571, 713, 855, 996, 1137], [1, 203, 404, 604, 802, 999, 1195, 1390, 1583], [1, 381, 754, 1125, 1494, 1859, 2218, 2565, 2892]],
    uart: [[20, 21], [18, 19]], i2c: 1, spi: { number: 0, count: 1 }, ledc: [6, 14, 40, 4], rmt: 2, counters: 0, i2s: 1, pdm: false, can: [1, 80, 16384], timers: 2, timerHz: [611, 40000000], baud: [40, 40],
    wake: { gpio: '0-5' }, classic: false,
    boot: 9, start: '2 8', heap: [334940, 303012, 298036, 155636], real: true
  },
  esp32s3: {
    name: 'ESP32-S3', otg: true, model: 'ESP32-S3', revision: 2, cores: 2, mhz: [240, 160, 80, 40, 20, 10], apb: 80, arch: 'xtensa',
    gpio: '0-21 26-48', readOnly: '', flash: '26-32', usb: '19 20', open: '0-3 9-14 17 18 26-48',
    adc1: '1-10', adc2: { pins: '11-20', why: 'wifi' }, touch: '- 1-14', touchUp: true, dac: '',
    curve: [[3, 124, 245, 365, 485, 605, 725, 844, 963], [3, 164, 325, 485, 645, 804, 963, 1121, 1278], [2, 234, 463, 691, 916, 1138, 1359, 1577, 1793], [1, 443, 864, 1281, 1701, 2118, 2515, 2865, 3126]],
    uart: [[44, 43], [15, 16], [19, 20]], i2c: 2, spi: { number: 0, count: 2 }, ledc: [8, 14, 40, 4], rmt: 4, counters: 4, i2s: 2, pdm: true, can: [1, 80, 16384], timers: 4, timerHz: [611, 40000000], baud: [40, 40],
    wake: { ext0: '0-21', ext1: '0-21', ext1Low: 'any', touch: true }, classic: false,
    boot: 0, start: '3 45 46', heap: [397224, 361384, 356236, 303092], real: true
  },
  esp32c6: {
    name: 'ESP32-C6', model: 'ESP32-C6', revision: 1, cores: 1, mhz: [160, 80, 40, 20, 10], apb: 40, arch: 'riscv',
    gpio: '0-30', readOnly: '', flash: '24-30', usb: '12 13', open: '2-30',
    adc1: '0-6', adc2: null, touch: '', touchUp: false, dac: '',
    curve: [[0, 138, 276, 414, 552, 690, 828, 966, 1104], [0, 183, 366, 548, 731, 914, 1097, 1280, 1462], [1, 271, 540, 810, 1079, 1348, 1617, 1886, 2155], [0, 516, 1032, 1547, 2061, 2574, 3087, 3599, 4109]],
    uart: [[17, 16], [4, 5], [4, 5]], i2c: 2, slow: { uart: 2, i2c: 1, sda: 6, scl: 7 }, spi: { number: 0, count: 1 }, ledc: [6, 20, 40, 4], rmt: 2, counters: 4, i2s: 1, pdm: false, can: [2, 40, 32768], timers: 2, timerHz: [268, 40000000], baud: [40, 40],
    wake: { ext1: '0-7', ext1Low: 'any', ext1Each: true, gpio: '0-7' }, classic: false,
    boot: 9, start: '4 5 8 15', heap: [473132, 440500, 435776, 417780], real: true
  },
  // The numbers are those of a sketch: 14 to 21 are A0 to A7. Pins, PWM and memory: variants/standard/pins_arduino.h and boards.txt of the package arduino:avr 1.8.7.
  // The datasheet of the ATmega328P, Atmel-42735B of November 2016, https://docs.arduino.cc/resources/datasheets/Atmel-42735-8-bit-AVR-Microcontroller-ATmega328-328P_Datasheet.pdf,
  // tables 32-1 and 32-2 (pages 365 and 366), at 5 V: LOW is up to 0.3 VCC = 1.5 V, HIGH from 0.6 VCC = 3 V on. A pin allows 40 mA (all together 200 mA: nobody checks that here).
  // INPUT_PULLUP has 20 to 50 kiloohms, and an output loses up to 0.9 V at 20 mA. The simulator takes 45 kiloohms and 25 ohms, as for the other chips.
  atmega328p: {
    name: 'ATmega328P', core: 'arduino:avr', about: '16 MHz, 32 KB flash, 2 KB RAM', cores: 1, mhz: [16], arch: 'avr', volts: 5, levels: [1.5, 3], ratio: true, word: 'pin',
    gpio: '0-21', readOnly: '20 21', onlyAnalog: '20 21', flash: '', usb: '', open: '0-21', adc1: '14-21', adc2: null, touch: '', dac: '', pwm: '3 5 6 9-11', interrupts: '2 3', uart: [[0, 1]], i2c: 1, file: '.hex'
  },
  // The Raspberry Pi Pico boards. Datasheets: https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf (tables 643 and 646) and https://datasheets.raspberrypi.com/rp2350/rp2350-datasheet.pdf
  // (table 1683): LOW is up to 0.8 V, HIGH from 2 V on, and the strongest setting of a pin is made for 12 mA. Speeds, pins of the serial ports and of I2C: boards.txt and variants/rpipico of the package
  // rp2040:rp2040 6.5.0. GPIO 29 measures the voltage of the board. 64 is no pin of the chip: it is the light of the W boards, which hangs on the Wi-Fi chip.
  rp2040: {
    name: 'RP2040', core: 'rp2040:rp2040', about: 'two cores, 200 MHz, 264 KB RAM', cores: 2, mhz: [200], arch: 'rp2', levels: [0.8, 2], mA: 12, word: 'pin',
    gpio: '0-29 64', readOnly: '', flash: '', usb: '', open: '0-29', adc1: '26-29', adc2: null, touch: '', dac: '', uart: [[1, 0], [9, 8]], i2c: 2, file: '.uf2'
  },
  rp2350: {
    name: 'RP2350', core: 'rp2040:rp2040', about: 'two cores, 150 MHz, 520 KB RAM', cores: 2, mhz: [150], arch: 'rp2', levels: [0.8, 2], mA: 12, word: 'pin',
    gpio: '0-29 64', readOnly: '', flash: '', usb: '', open: '0-29', adc1: '26-29', adc2: null, touch: '', dac: '', uart: [[1, 0], [9, 8]], i2c: 2, file: '.uf2'
  },
  // The Arduino Uno R4 and Nano R4. The numbers are those of a sketch, as in variants/ of the package arduino:renesas_uno 1.6.0. Pins with PWM and interrupts: pinmux.inc of each board there.
  // The datasheet R01DS0355EJ0110, https://www.renesas.com/en/document/dst/ra4m1-group-datasheet, table 2.4 (page 30), at 5 V: LOW is up to 0.2 VCC = 1 V, HIGH from 0.8 VCC = 4 V on.
  // Arduino says 8 mA for a pin: page 10 of https://docs.arduino.cc/resources/datasheets/ABX00080-datasheet.pdf
  ra4m1: {
    name: 'RA4M1', core: 'arduino:renesas_uno', about: '48 MHz, 256 KB flash, 32 KB RAM', cores: 1, mhz: [48], arch: 'ra4m1', volts: 5, levels: [1, 4], ratio: true, mA: 8, word: 'pin',
    gpio: '0-27', readOnly: '', flash: '', usb: '', open: '0-27', adc1: '14-21', adc2: null, touch: '', dac: '14', pwm: '0-13 18 19', interrupts: '0-3 8 12 13 15-19', uart: [[0, 1]], i2c: 1, file: '.bin'
  }
};
/** The voltage of HIGH, and what counts as LOW and HIGH at an input. */
export const highOf = chip => chip.volts ?? 3.3, levelsOf = chip => chip.levels ?? [0.9, 2.4], middleOf = chip => chip.levels ? (chip.levels[0] + chip.levels[1]) / 2 : 1.6;

/** "0-5 7" → [0, 1, 2, 3, 4, 5, 7]. "-" → -1 */
export const range = (text = '') => text.split(' ').filter(Boolean).flatMap(t => { if (t === '-') return [-1]; const [a, b = a] = t.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
