// For boards that are no ESP32 (their chip has "core" in parts/boards/chips.mjs), first the Arduino Uno R3 and the Nano. Most sketches here are for the ESP32,
// and somebody can choose another board for them. The compiler only says that a name is unknown. These sentences say why, and what to do.
import { range } from '../parts/boards/chips.mjs';
import { behind, hasRadio, pinOf, pinsInWords } from '../parts/boards/index.mjs';
import { blank } from './sketch.mjs';

const other = 'Choose a board with an ESP32 for this sketch.';
/** Header files of the ESP32: [which ones, what to say]. The first one that fits counts. */
const headers = [
  [/^(BluetoothSerial|BLE\w*|NimBLE\w*|esp_bt\w*|esp_gap\w*|esp_spp\w*)\.h$/, b => !hasRadio(b) && `The ${b.name} has no Bluetooth. ${other}`],
  [/^(WiFi\w*|WebServer|HTTP\w*|ESPmDNS|ESP8266\w*|ESPAsync\w*|AsyncTCP|AsyncUDP|DNSServer|ArduinoOTA|Update|Network\w*|esp_now|esp_wifi|esp_http\w*|esp_sntp|ArduinoIoTCloud|Arduino_ConnectionHandler|ETH|lwip\/\w+)\.h$/, b => !hasRadio(b) && `The ${b.name} has no Wi-Fi. ${other}`],
  [/^Preferences\.h$/, b => `Preferences is only for the ESP32. The ${b.name} keeps values in its EEPROM: write #include <EEPROM.h>, then EEPROM.put(0, value); and EEPROM.get(0, value); The example "Remember a number" shows it.`],
  [/^(LittleFS|SPIFFS|FFat|FS|esp_littlefs)\.h$/, b => `The ${b.name} has no room for files. Use a memory card and #include <SD.h>, or the EEPROM for a few values.`],
  [/^ESP32Servo\.h$/, () => 'ESP32Servo is only for the ESP32. Write #include <Servo.h>. The other lines can stay.'],
  [/^esp_task_wdt\.h$/, b => b.chip.arch === 'avr' && 'The watchdog has another library here: #include <avr/wdt.h>, then wdt_enable(WDTO_2S); in setup() and wdt_reset(); in loop().'],
  [/^(esp_sleep|driver\/rtc_io)\.h$/, b => b.chip.arch === 'avr' && 'This chip sleeps in another way: see the library Low-Power, or #include <avr/sleep.h>.'],
  [/^ESP_I2S\.h$|^driver\/i2s/, b => `The ${b.chip.name} has no I2S for sound. ${other}`],
  [/^(vector|string|map|list|set|array|deque|queue|functional|memory|algorithm|iostream|sstream|utility|tuple|optional|atomic|mutex|thread|chrono|cstdint|cstring|cmath|cstdio|cstdlib)$/, b => b.chip.arch === 'avr' && 'The compiler for this chip has no standard library of C++, so there is no std::vector and no std::string. Use an array, and String or char.'],
  [/^(esp_|esp32|driver\/|hal\/|soc\/|rom\/|freertos\/|nvs|sdkconfig|USB)/, b => `This file belongs to the ESP32. The ${b.name} has another chip. ${other}`]
];
/** What to do about an #include line, or ''. */
export const headerForOthers = (name, board) => { for (const [sign, say] of headers) if (sign.test(name)) { const text = say(board); if (text) return text; } return ''; };

/** Names and functions: [sign in the message of the compiler, what to say, a second sign in the line of the sketch]. */
const names = b => {
  const { chip } = b, avr = chip.arch === 'avr', only = `belongs to the ESP32. The ${b.name} has another chip.`, net = `The ${b.name} has no Wi-Fi, so it does not know the time or other computers. ${other}`;
  return [
    avr && [/no member named 'printf'/, 'Serial.printf() does not exist on this board. Print one piece after the other: Serial.print("Value: "); Serial.println(value);'],
    avr && [/'?Serial[123]'? was not declared/, `The ${b.name} has only one serial port, and the Serial Monitor uses it. For another device use the library SoftwareSerial: #include <SoftwareSerial.h> and SoftwareSerial port(10, 11); That is RX, TX.`],
    avr && [/no matching function for call to '(HardwareSerial|Serial_)::begin/, 'Here Serial.begin() takes only the speed, for example Serial.begin(9600); The pins of Serial are always 0 and 1.'],
    [/'(ledc\w+)' was not declared/, `ledcAttach(), ledcWrite() and the others belong to the ESP32. Here write analogWrite(pin, value); with a value from 0 to 255${chip.pwm ? `. It works at ${pinsInWords(chip.pwm, b)}` : ''}.`],
    [/'analogWrite(Frequency|Resolution)' was not declared/, 'Here analogWrite() always takes 0 to 255, and nobody can choose its frequency. Leave this line out.'],
    avr && [/'(analogReadResolution|analogSetAttenuation|analogSetPinAttenuation|ADC_\w+db)' was not declared/, 'On this board, analogRead() always gives 0 to 1023, for 0 to 5 V. Leave this line out.'],
    [/'analogReadMilliVolts' was not declared/, avr ? 'analogReadMilliVolts() belongs to the ESP32. Here write: long millivolts = analogRead(A0) * 5000L / 1023;' : `analogReadMilliVolts() ${only}`],
    [/'(dacWrite|dacDisable|DAC\d)' was not declared/, `The ${chip.name} has no real analog outputs. Use analogWrite(): that is PWM.`],
    [/'(touchRead|touchAttachInterrupt\w*|T\d)' was not declared/, `The ${chip.name} has no touch pins. Use a button, or a touch sensor with a chip of its own (TTP223).`],
    [/'(IRAM_ATTR|DRAM_ATTR|RTC_DATA_ATTR|ICACHE_RAM_ATTR)' |(expected (initializer|constructor)|expected ',' or ';') before '(pressed|\w+)'/, 'IRAM_ATTR and RTC_DATA_ATTR belong to the ESP32. Leave the word out.', /\b(IRAM_ATTR|DRAM_ATTR|RTC_DATA_ATTR|ICACHE_RAM_ATTR)\b/],
    [/'(xTask\w+|vTask\w+|xQueue\w+|xSemaphore\w+|TaskHandle_t|QueueHandle_t|SemaphoreHandle_t|portMUX_\w+|pdMS_TO_TICKS|portMAX_DELAY|portTICK_PERIOD_MS)' (was not|does not)/, `Tasks (FreeRTOS) belong to the ESP32. The ${chip.name} has one processor core and does one thing after the other. Use millis() in loop() for several jobs.`],
    [/'(timerBegin|timerAttachInterrupt|timerAlarm\w*|hw_timer_t)' (was not|does not)/, `The timer functions of the ESP32 do not exist here. Use millis()${avr ? ', or the library TimerOne' : ''}.`],
    [/'ESP' was not declared/, avr ? 'ESP belongs to the ESP32. To restart this board from the sketch: #include <avr/wdt.h>, then wdt_enable(WDTO_15MS); while (true) {}' : `ESP ${only}`],
    [/'(configTime|configTzTime|getLocalTime|WiFi|WiFiClient|WiFiUDP|HTTPClient|WebServer)' (was not|does not)/, !hasRadio(b) && net],
    [/'(rgbLedWrite|neopixelWrite|RGB_BUILTIN)' was not declared/, `This function is for the light of an ESP32 board. Use the library Adafruit NeoPixel.`],
    [/'(LED_RED|LED_GREEN|LED_BLUE)' was not declared/, `The ${b.name} does not have these names. Its light is LED_BUILTIN.`],
    [/'D(\d+)' was not declared/, m => `Here a sketch writes only the number: ${m[1]}, and not D${m[1]}.`],
    [/'(log_[eiwdv]|esp_\w+|ESP_\w+|gpio_\w+|GPIO_NUM_\d+|rtc_\w+|psram\w*|ps_malloc|heap_caps_\w+|temperatureRead|hallRead|getCpuFrequencyMhz|setCpuFrequencyMhz|btStart|btStop|rmt\w+|pcnt_\w+|sigmaDelta\w+)' (was not|does not)/, m => `${m[1]} ${only}`],
    avr && [/requires #include <initializer_list>/, 'The compiler for this chip does not know a list inside of the for line. Write the list first: const int pins[] = {4, 5, 6}; and then for (int pin : pins)'],
    avr && [/of 'std'|'std' (does not name|has not been declared|is not a)|'std::/, 'The compiler for this chip has no standard library of C++, so there is no std::string. Use String or char.'],
    avr && [/SPIClass|TwoWire::(begin|setPins)|'class SPIClass'|no matching function for call to '(TwoWire|SPIClass)::begin/, `On this board, I2C and SPI have fixed pins: SDA is A4, SCL is A5, SCK is 13, MISO is 12 and MOSI is 11. Write Wire.begin(); and SPI.begin(); without numbers.`]
  ].filter(rule => rule && rule[1]);
};
/** What a message of the compiler means on this board, or ''. */
export function explainForOthers(text, board, line = '') {
  const own = text.replace(/; did you mean '[^']*'\??/g, ''), header = /^([\w./-]+): No such file/.exec(own.replace(/^fatal error: /, ''))?.[1];
  if (header) return headerForOthers(header, board);
  for (const [sign, say, code] of names(board)) { const m = sign.exec(own); if (m && (!code || code.test(line))) return typeof say === 'string' ? say : say(m); }
  return '';
}

/** A sketch for the ESP32 includes a file of the ESP32. There may be a library with the same name for this board (WiFi.h is one), and then the errors are strange. So this comes first: [{ file, line, text }]. Lines between #if and #endif do not count. */
export function foreign(files, board) {
  const found = [];
  for (const [file, text] of Object.entries(files)) {
    if (!/\.(ino|h|hpp|cpp|c)$/.test(file)) continue;
    let depth = 0;
    const lines = text.split('\n');
    blank(text).split('\n').forEach((l, i) => {
      if (/^\s*#\s*if/.test(l)) depth += file.endsWith('.h') && /^\s*#\s*ifndef\b/.test(l) ? 0 : 1; else if (/^\s*#\s*endif/.test(l)) depth = Math.max(0, depth - 1);
      const name = !depth && /^\s*#\s*include\b/.test(l) && /[<"]([^>"]+)[>"]/.exec(lines[i])?.[1], say = name && !(name in files) && headerForOthers(name, board);
      if (say) found.push({ file, line: i + 1, kind: 'error', text: `${name}: ${say}` });
    });
  }
  return found.filter((f, i) => found.findIndex(g => g.text.split(': ')[1] === f.text.split(': ')[1]) === i);
}

/** The sketch can be built, but it will do something else than on an ESP32: warnings [{ file, line, text }]. Only where the number of the pin can be read in the sketch. */
export function careful(files, board) {
  const { chip } = board, all = Object.entries(files).filter(([f]) => /\.(ino|h|cpp)$/.test(f)).map(([f, t]) => [f, blank(t)]), code = all.map(([, t]) => t).join('\n'), said = new Set(), out = [];
  const values = new Map([...code.matchAll(/^\s*(?:#\s*define\s+(\w+)\s+(\w+)|(?:(?:static|const|constexpr)\s+)+(?:int|byte|uint8_t|short|unsigned|long)\s+(\w+)\s*=\s*(\w+)\s*;)/gm)].map(m => [m[1] || m[3], m[2] || m[4]]));
  /** The pin behind a word in the sketch, or undefined. */
  const pin = word => { for (let i = 0; i < 4 && values.has(word); i++) word = values.get(word); return /^\d+$/.test(word) ? behind(+word, board) : board.names[word]; };
  const each = (pattern, bad, say) => { for (const [file, text] of all) for (const m of text.matchAll(pattern)) { const n = pin(m[1]); if (n === undefined || !bad(n) || said.has(say(n))) continue; said.add(say(n)); out.push({ file, line: text.slice(0, m.index).split('\n').length, kind: 'warning', text: say(n) }); } };
  const pwm = range(chip.pwm), wake = range(chip.interrupts), name = n => { const k = pinOf(n, board) ?? n; return /^\d/.test(k) ? `Pin ${k}` : k; };
  if (chip.pwm) each(/\banalogWrite\s*\(\s*(\w+)\s*,/g, n => !pwm.includes(n), n => `${name(n)} of the ${board.name} cannot do PWM. analogWrite() only switches it on or off there: off for 0 to 127, on for 128 to 255. Use ${pinsInWords(chip.pwm, board)}.`);
  if (chip.interrupts) each(/\battachInterrupt\s*\(\s*(?:digitalPinToInterrupt\s*\(\s*)(\w+)\s*\)/g, n => !wake.includes(n), n => `attachInterrupt() does nothing at ${name(n).replace('Pin', 'pin')} of the ${board.name}. Use ${pinsInWords(chip.interrupts, board)}.`);
  if (chip.arch === 'avr' && /\banalogRead\s*\(/.test(code)) for (const [file, text] of all) { const at = text.search(/\b409[56](\.0*f?)?\b/); if (at >= 0 && !said.has('4095')) { said.add('4095'); out.push({ file, line: text.slice(0, at).split('\n').length, kind: 'warning', text: `analogRead() gives 0 to 1023 on the ${board.name}, and not 0 to 4095 as on the ESP32. Write 1023 here.` }); } }
  return out;
}
