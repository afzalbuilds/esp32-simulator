// Many sketches on the internet are older than version 3 of the ESP32 package, or they are for another board. The compiler
// only says that a name is unknown. These sentences say what to write instead. They are true for the Arduino IDE, too.
import { range } from '../parts/boards/chips.mjs';
import { pinOf, pinsInWords } from '../parts/boards/index.mjs';
import { withPin } from './boards.mjs';
import { explainForOthers } from './explain-others.mjs';
import { blank } from './sketch.mjs';

const since = 'since version 3 of the ESP32 package';
const names = [
  [/\bledc(Setup|AttachPin|DetachPin)\b/, `${since[0].toUpperCase()}${since.slice(1)}, PWM needs one line: ledcAttach(pin, 5000, 8); and then ledcWrite(pin, value); with the number of the pin, not of a channel.`],
  [/\btimerAlarm(Write|Enable|Disable|Enabled)\b|\btimer(Begin|AttachInterrupt|SetDivider|SetCountUp|SetAutoReload)\b/, `Timers have other functions ${since}: timer = timerBegin(1000000); timerAttachInterrupt(timer, &function); timerAlarm(timer, 1000000, true, 0); The last line means: every 1000000 microseconds, again and again.`],
  [/\bSYSTEM_EVENT_/, 'The names of the Wi-Fi events are longer now, for example ARDUINO_EVENT_WIFI_STA_GOT_IP and ARDUINO_EVENT_WIFI_STA_DISCONNECTED.'],
  [/\besp_now_(register_)?recv_cb/, `The function that gets ESP-NOW messages begins like this ${since}: void received(const esp_now_recv_info_t *info, const uint8_t *data, int size). The address of the sender is info->src_addr.`],
  [/\besp_now_(register_)?send_cb/, 'The function that hears about sent ESP-NOW messages begins like this since version 3.3 of the ESP32 package: void sent(const wifi_tx_info_t *info, esp_now_send_status_t status).'],
  [/'(const )?String'[^']*'(const )?std::(\w+::)?(basic_)?string|'String' to non-scalar type 'std::/, `The Bluetooth functions give a String ${since}, not a std::string: String text = characteristic->getValue();`],
  [/\bhallRead\b/, `hallRead() is gone ${since}.`],
  [/\b(D[0-8]|A[1-9]|A1\d)'/, 'These names of pins are from another board. For the ESP32 write the number of the GPIO, for example 4.']
];
/** How a sketch writes a pin of this board: 4 or D4. */
const written = (n, b) => b.numbered ? n : pinOf(n, b) ?? n;
/** The pins of the serial port that is free for other devices, "RX, TX". Without a USB serial port, the first one belongs to the Serial Monitor. */
const freePort = b => (b.usb ? [b.names.RX, b.names.TX] : b.chip.uart[1]).map(n => written(n, b)).join(', ');
/** The same for other boards: most sketches are written for the first ESP32 on a DevKit V1, and other boards and chips do not have everything of it. */
const onBoard = b => {
  const { chip, trio } = b, colors = trio && ['red', 'green', 'blue'].map(c => trio[c]), feel = range(chip.touch).filter(n => pinOf(n, b)), port = freePort(b), pin = b.numbered ? [4, 2].find(n => !range(chip.start).includes(n)) : 'D1', wake = chip.wake.gpio && !chip.wake.ext1 ? `esp_deep_sleep_enable_gpio_wakeup(1ULL << ${pin}, ESP_GPIO_WAKEUP_GPIO_LOW);` : `esp_sleep_enable_ext1_wakeup(1ULL << ${pin}, ESP_EXT1_WAKEUP_ANY_LOW);`;
  return [
    !b.led && trio && [/\bLED_BUILTIN\b/, `The ${b.name} has no LED_BUILTIN. Its light has three pins: GPIO ${colors[0]} is red, ${colors[1]} is green and ${colors[2]} is blue. LOW switches a color on: digitalWrite(${colors[0]}, LOW);`],
    !b.led && !b.rgb && !trio && [/\bLED_BUILTIN\b/, `The ${b.name} has no LED for the sketch. Connect one with a pin and use its ${b.numbered ? 'number, for example 4' : 'name, for example D10'}.`],
    !chip.dac && [/\b(dacWrite|dacDisable|DAC[12])\b/, `The ${chip.name} has no real analog outputs. Use analogWrite(): that is PWM.`],
    !range(chip.touch).length && [/\b(touchRead|touchAttachInterrupt\w*|touchDetachInterrupt|touchSleepWakeUpEnable|esp_sleep_enable_touchpad_wakeup|T\d+)\b/, `The ${chip.name} has no touch pins.`],
    range(chip.touch).length && !b.names.T1 && [/\bT\d+'/, `The ${b.name} has no names like T0 for touch pins. Write touchRead(${written(feel[0], b)})${feel.length > 1 ? ` for example. The other pins for it: ${pinsInWords(chip.touch, b)}` : ''}.`],
    !chip.classic && [/\bBluetoothSerial\b/, `The ${chip.name} has only Bluetooth LE, so BluetoothSerial does not exist there. The example "Bluetooth LE" shows the other way.`],
    chip.uart.length < 3 && [/'?Serial2\b/, `The ${chip.name} has no Serial2. For another device use Serial1.begin(9600, SERIAL_8N1, ${port});`],
    b.usb && [/too many arguments|no matching (member )?function/i, `On this board Serial is the USB socket. It has no pins. For another device use Serial1.begin(9600, SERIAL_8N1, ${port});`, /\bSerial\.begin\s*\(/],
    !chip.wake.ext0 && [/\besp_sleep_enable_ext0_wakeup\b/, `The ${chip.name} cannot do that. Write ${wake}`],
    !chip.wake.ext1 && [/\b(esp_sleep_enable_ext1_wakeup\w*|ESP_EXT1_WAKEUP_\w+)\b/, `The ${chip.name} cannot do that. Write ${wake}`],
    !chip.counters && [/\bpcnt_\w+/, `The ${chip.name} has no pulse counter. Count with attachInterrupt().`],
    chip.i2c < 2 && [/\bWire1\b/, `The ${chip.name} has only one I2C bus: Wire.`],
    chip.name !== 'ESP32' && [/\bVSPI\b/, 'This chip has other names for SPI. Write FSPI, or use SPI.'],
    b.numbers && [/'digitalPinToGPIONumber' (is not a type|has not been declared)|type name 'digitalPinToGPIONumber'|function-like macro invocation|\bmacro ["']\w+["'] (requires|passed) \d+ argument/, `For the ${b.name}, the ESP32 package changes the words pinMode, digitalWrite, digitalRead and others of this kind. So a class cannot have a function with such a name, also not in a library. ${legacy}`, changed],
    trio && [/\bRGB_BUILTIN\b/, `The ${b.name} has a light with three pins: ${'LED_RED' in b.names ? 'LED_RED, LED_GREEN and LED_BLUE' : `GPIO ${colors[0]} is red, ${colors[1]} is green and ${colors[2]} is blue`}. LOW switches a color on: digitalWrite(${'LED_RED' in b.names ? 'LED_RED' : colors[0]}, LOW);`],
    !('LED_RED' in b.names) && [/\bLED_(RED|GREEN|BLUE)'/, trio ? `The ${b.name} does not have these names. Write the number of the GPIO: ${colors[0]} is red, ${colors[1]} is green and ${colors[2]} is blue.` : `The ${b.name} does not have these names. They are for boards with three lights, for example the Arduino Nano ESP32.`],
    !b.numbered && [/\b(D\d+|A\d+)'/, `The ${b.name} has these pins: ${pinsInWords([...b.printed.keys()].filter(n => /^D\d/.test(b.printed.get(n))).join(' '), b)}. Analog: ${Object.keys(b.names).filter(n => /^A\d/.test(n)).join(', ')}.`]
  ].filter(Boolean);
};
/** A line with one of the functions that the ESP32 package changes for a board with numbers of its own. */
const changed = new RegExp(`\\b(${Object.values(withPin).join(' ').replaceAll(' ', '|')})\\s*\\(`);
/** The other way to count the pins, for a board with numbers of its own. */
const legacy = 'Choose the Pin Numbering "By GPIO number (legacy)", and write names in the sketch: D4 and not 4.';
/** What a message of the compiler means, or ''. line: this line of the sketch. Some rules have a second sign for it. */
const explain = (text, board, line = '') => { if (board?.chip.core) return explainForOthers(text, board, line); const own = text.replace(/; did you mean '[^']*'\??/g, ''); return (board ? [...onBoard(board), ...names] : names).find(([sign, , code]) => sign.test(own) && (!code || code.test(line)))?.[1] || ''; };   // the name after "did you mean" is only a guess of the compiler
/** Adds to each error what it means. Every explanation comes only once. files: { name: text } of the sketch. troubles: from knownTroubles(). They come first. A library that does not know this chip has many errors inside of itself. They say nothing to a beginner, so they go. */
export function explainAll(errors, files, board, troubles = []) {
  const said = new Set();
  for (const e of errors) { const tip = explain(e.text, board, files[e.file]?.split('\n')[e.line - 1]); if (tip && !said.has(tip)) { said.add(tip); e.text += `. ${tip}`; } }
  return errors.length ? [...troubles, ...errors.filter(e => !e.inside || !troubles.some(t => t.refuses === e.inside))] : [];
}

// These libraries do not work on a real board with one of the newer chips. TFT_eSPI does work here in the usual way, because runtime/compat helps it. Nothing may pretend to work, so the page says it.
// Each line was tried as real firmware with the ESP32 package 3.3.7: [library, newest version with this trouble, chip, what to say, the lines in the sketch that repair it].
// "numbers" instead of a chip: every board where a sketch writes other numbers than those of the GPIOs. "every": all boards. A pattern instead of a library: a function of the ESP32 package itself.
const refused = (chip, more = '') => `does not know the ${chip}. The Arduino IDE cannot make a program for a real board with it.${more}`;
const troubles = [
  ['OneWire', '2.3.8', 'esp32c6', refused('ESP32-C6', ' Choose another board, for example the XIAO ESP32C3.')],
  ['TFT_eSPI', '2.5.43', 'esp32c6', refused('ESP32-C6', ' Use another library for the display, for example Adafruit ILI9341.')],
  ['TFT_eSPI', '2.5.43', 'esp32s3', 'does not work on a real ESP32-S3 without two more lines in the file tft_setup.h: #define USE_FSPI_PORT and #define TFT_MISO <MISO>', [/^\s*#\s*define\s+USE_[FH]SPI_PORT\b/m, /^\s*#\s*define\s+TFT_MISO\b/m]],
  ['TFT_eSPI', '2.5.43', 'esp32c3', 'does not work on a real ESP32-C3 without four more lines in the file tft_setup.h. They are in docs/BOARDS.md, in the part about libraries.', [/^\s*#\s*define\s+REG_SPI_BASE\b/m, /^\s*#\s*define\s+TFT_MISO\b/m]],
  ['TFT_eSPI', '2.5.43', 'numbers', `mixes the numbers of the pins with the GPIOs, so the display shows nothing on a real <BOARD>. ${legacy}`, [/(?!)/]],   // no line in the sketch repairs it
  ['Adafruit NeoPixel', '1.16.0', 'numbers', `cannot be built for a real <BOARD> with the usual setting. ${legacy}`],
  ...[['OneWire', '2.3.8'], ['ESP32Servo', '6.0.0'], [/\bshift(Out|In)(?=\s*\()/, '']].map(([name, version]) => [name, version, 'numbers', `wants the GPIO, and not the number of the pin. ${legacy}`, [/\bdigitalPinToGPIONumber\s*\(/]]),
  [/\bi2s_driver_install(?=\s*\()/, '', 'every', 'belongs to the older driver for sound, driver/i2s.h. The ESP32 package 3.x still has it, and 4.0 does not. For a new sketch, ESP_I2S.h is the better way.', [/(?!)/]]   // the compiler of the ESP32 package says this, too
];
const older = (a, b) => { const [x, y] = [a, b].map(v => v.split('.').map(Number)), i = x.findIndex((n, k) => n !== y[k]); return i < 0 || x[i] < (y[i] ?? 0); };   // or the same version
/** What somebody must know about the libraries of a sketch before they buy a board with this chip. libraries: [{ name, version }]. */
export const knownTroubles = (libraries, files, board) => troubles.flatMap(([name, version, chip, text, repair]) => {
  if (chip === 'numbers' ? !board.numbers : chip !== 'every' && chip !== board.chipId) return [];
  const code = Object.values(files).join('\n'), used = name instanceof RegExp, [file, at] = used && Object.entries(files).map(([f, t]) => [f, blank(t)]).find(([, t]) => name.test(t)) || ['', ''], l = used ? file && { name: `${name.exec(at)[0]}()` } : libraries.find(l => l.name === name && older(l.version, version));
  if (!l || repair?.every(line => line.test(code))) return [];
  return [{ file, line: used ? at.slice(0, name.exec(at).index).split('\n').length : 0, kind: 'warning', text: `${l.name} ${l.version ? `${l.version} ` : ''}${text.replace('<MISO>', written(board.names.MISO, board)).replace('<BOARD>', board.name)}`, ...(repair ? {} : { refuses: name }) }];
});

const headers = {
  'I2S.h': 'The ESP32 package 3.x does not have I2S.h any more. Its new name is ESP_I2S.h, and its functions are different: I2S.setPins(), and I2S.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO).',
  'analogWrite.h': 'The ESP32 package has analogWrite() itself. Delete this line.', 'Tone32.h': 'The ESP32 package has tone() itself. Delete this line.',
  'ESP8266WiFi.h': 'This sketch is for the ESP8266. For the ESP32 write #include <WiFi.h>.', 'ESP8266WebServer.h': 'This sketch is for the ESP8266. For the ESP32 write #include <WebServer.h>, and WebServer instead of ESP8266WebServer.',
  'ESP8266HTTPClient.h': 'This sketch is for the ESP8266. For the ESP32 write #include <HTTPClient.h>.', 'ESP8266mDNS.h': 'This sketch is for the ESP8266. For the ESP32 write #include <ESPmDNS.h>.', 'ESPAsyncTCP.h': 'This sketch is for the ESP8266. For the ESP32 write #include <AsyncTCP.h>.',
  'WiFiNINA.h': 'This sketch is for another board. For the ESP32 write #include <WiFi.h>.', 'WiFi101.h': 'This sketch is for another board. For the ESP32 write #include <WiFi.h>.',
  'Servo.h': 'This library does not know the ESP32. Install ESP32Servo and write #include <ESP32Servo.h>.', 'SoftwareSerial.h': 'The ESP32 does not need it, because it has three real serial ports. Use Serial2.begin(9600, SERIAL_8N1, 16, 17).',
  'WiFiS3.h': 'This library is for the Arduino Uno R4 WiFi. Choose this board, or write #include <WiFi.h> for the ESP32.',
  'OTAUpdate.h': 'This library is for the Arduino Uno R4 WiFi. Choose this board. For a new sketch over Wi-Fi on the ESP32, write #include <ArduinoOTA.h>.',
  'Arduino_LED_Matrix.h': 'This library is for the lights on the Arduino Uno R4 WiFi. Choose this board, or use another display.', 'RTC.h': 'This library is for the calendar in the Arduino Uno R4. An ESP32 gets the time over Wi-Fi: configTime(0, 0, "pool.ntp.org"); and then getLocalTime().',
  'WDT.h': 'This library is for the Arduino Uno R4. For the ESP32 write #include <esp_task_wdt.h>.', 'Arduino_FreeRTOS.h': 'The ESP32 has FreeRTOS inside. Delete this line, and also vTaskStartScheduler().',
  'avr/io.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'avr/interrupt.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'avr/wdt.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'avr/sleep.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'TimerOne.h': 'This library is for an Arduino with another chip. The ESP32 has timerBegin().'
};
/** What to do about an #include line, or ''. */
export const explainHeader = (name, board) => name === 'SoftwareSerial.h' && board && board.chipId !== 'esp32'
  ? `The ${board.chip.name} does not need it, because it has a real serial port for other devices. Use Serial1.begin(9600, SERIAL_8N1, ${freePort(board)}).` : headers[name] || '';
