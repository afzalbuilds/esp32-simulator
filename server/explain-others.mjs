// For boards that are no ESP32 (their chip has "core" in parts/boards/chips.mjs): the Arduino Uno R3 and the Nano, the Uno R4 and the Nano R4, and the Raspberry Pi Pico boards. Most sketches here are for the ESP32,
// and somebody can choose another board for them. The compiler only says that a name is unknown. These sentences say why, and what to do.
import { range } from '../parts/boards/chips.mjs';
import { behind, hasRadio, pinOf, pinsInWords } from '../parts/boards/index.mjs';
import { blank } from './sketch.mjs';

const other = 'Choose a board with an ESP32 for this sketch.', isPico = b => b.chip.arch === 'rp2', isR4 = b => b.chip.arch === 'ra4m1', noAir = b => !hasRadio(b) && !b.wireless, hasS3 = b => b.wifi === 'WiFiS3.h', isPicoW = b => isPico(b) && !!b.wifi;   // the Pico W and the Uno R4 WiFi have Bluetooth, too, but the simulator does not
/** Header files of the ESP32: [which ones, what to say]. The first one that fits counts. The first AIR lines are for Wi-Fi and Bluetooth, see careful(). */
const AIR = 3, headers = [
  [/^(BluetoothSerial|BLE\w*|NimBLE\w*|esp_bt\w*|esp_gap\w*|esp_spp\w*)\.h$/, b => noAir(b) && `The ${b.name} has no Bluetooth. ${other}`],
  [/^WiFiS3\.h$/, b => !hasS3(b) && `This library is for the Arduino Uno R4 WiFi. ${isPicoW(b) ? `The ${b.name} has #include <WiFi.h>.` : 'Choose this board for the sketch.'}`],
  [/^(WiFi\w*|WebServer|HTTP\w*|ESPmDNS|ESP8266\w*|ESPAsync\w*|AsyncTCP|AsyncUDP|DNSServer|ArduinoOTA|Update|Network\w*|esp_now|esp_wifi|esp_http\w*|esp_sntp|ArduinoIoTCloud|Arduino_ConnectionHandler|ETH|lwip\/\w+)\.h$/, b => noAir(b) && `The ${b.name} has no Wi-Fi. ${other}`],
  [/^(WebServer|HTTPClient|WiFiClientSecure|WiFiMulti|ESPmDNS|ESPAsync\w*|AsyncTCP|AsyncUDP|ArduinoOTA|Update|Network\w*)\.h$/, b => hasS3(b) && `This library belongs to the ESP32. The ${b.name} has #include <WiFiS3.h>, with WiFiServer, WiFiClient, WiFiSSLClient and WiFiUDP. To load web pages, the library ArduinoHttpClient helps. For a new sketch over Wi-Fi, it has #include <OTAUpdate.h>.`],
  [/^(BluetoothSerial|SerialBT|BLE\w*|NimBLE\w*|ArduinoBLE|Bluetooth\w+|(Keyboard|Mouse|Joystick)(BT|BLE)|HID_Bluetooth|BTstackLib|btstack\w*)\.h$/, b => isPicoW(b) && `The simulator does not have the Bluetooth of the ${b.name} yet. Its Wi-Fi works. ${other}`],
  [/^ESPmDNS\.h$/, b => isPicoW(b) && 'This library belongs to the ESP32. Here it is #include <LEAmDNS.h>. MDNS.begin("pico"); in setup() stays the same, and loop() needs the line MDNS.update();'],
  [/^(esp_now|ESP32_NOW\w*)\.h$/, b => isPicoW(b) && `ESP-NOW works only between boards with an ESP32. The ${b.name} can send messages with #include <WiFiUdp.h>.`],
  [/^(esp_wifi|esp_sntp|Network\w*|Update|ETH)\.h$/, b => isPicoW(b) && `This file belongs to the ESP32. For Wi-Fi, the ${b.name} has #include <WiFi.h>. ${other}`],
  [/^(ArduinoIoTCloud|Arduino_ConnectionHandler)\.h$/, b => isPicoW(b) && `Arduino Cloud does not work with the ${b.name} in the simulator. ${other}`],
  [/^RPAsyncTCP\.h$/, () => 'On this board, ESPAsyncWebServer needs one more library with the name RPAsyncTCP. Or use #include <WebServer.h>, which is there already.'],
  [/^(WiFiManager|AsyncTCP|ESPAsyncTCP|ESPAsyncWiFiManager)\.h$/, b => isPicoW(b) && `This library belongs to the ESP32 and the ESP8266. The ${b.name} has #include <WiFi.h>, and WebServer.h and HTTPClient.h.`],
  [/^(BluetoothSerial|BLE\w*|NimBLE\w*)\.h$/, b => hasS3(b) && `This library belongs to the ESP32, and the simulator does not have the Bluetooth of the ${b.name} yet. ${other}`],
  [/^Preferences\.h$/, b => isR4(b) && b.wireless && `On the ${b.name}, Preferences keeps its values in the Wi-Fi chip, and the simulator does not have that memory. Use the EEPROM: write #include <EEPROM.h>, then EEPROM.put(0, value); and EEPROM.get(0, value);`],
  [/^Preferences\.h$/, b => isPico(b) ? 'Preferences is only for the ESP32. A Pico keeps values with #include <EEPROM.h>: first EEPROM.begin(512); then EEPROM.put(0, value); and EEPROM.commit(); and EEPROM.get(0, value); reads it again.' : `Preferences is only for the ESP32. The ${b.name} keeps values in its EEPROM: write #include <EEPROM.h>, then EEPROM.put(0, value); and EEPROM.get(0, value); The example "Remember a number" shows it.`],
  [/^(SPIFFS|FFat|esp_littlefs)\.h$/, b => isPico(b) && 'This file system belongs to the ESP32. A Pico has LittleFS: write #include <LittleFS.h>, and LittleFS in place of the old name.'],
  [/^(LittleFS|SPIFFS|FFat|FS|esp_littlefs)\.h$/, b => (b.chip.arch === 'avr' || isR4(b)) && `The ${b.name} has no room for files. Use a memory card and #include <SD.h>, or the EEPROM for a few values.`],
  [/^ESP32Servo\.h$/, () => 'ESP32Servo is only for the ESP32. Write #include <Servo.h>. The other lines can stay.'],
  [/^esp_task_wdt\.h$/, b => b.chip.arch === 'avr' && 'The watchdog has another library here: #include <avr/wdt.h>, then wdt_enable(WDTO_2S); in setup() and wdt_reset(); in loop().'],
  [/^esp_task_wdt\.h$/, b => isPico(b) && 'The watchdog needs no file here: rp2040.wdt_begin(2000); in setup() and rp2040.wdt_reset(); in loop().'],
  [/^esp_task_wdt\.h$/, b => isR4(b) && 'The watchdog has another library here: #include <WDT.h>, then WDT.begin(2000); in setup() and WDT.refresh(); in loop().'],
  [/^Arduino_LED_Matrix\.h$/, () => 'This library is for the lights on the Arduino Uno R4 WiFi. Choose this board, or use another display.'],
  [/^RTC\.h$/, b => !isR4(b) && `This library is for the calendar in the Arduino Uno R4. With the ${b.name}, use a clock part, for example the DS3231 with #include <RTClib.h>.`],
  [/^WDT\.h$/, b => b.chip.arch === 'avr' && 'This library is for the Arduino Uno R4. Here it is #include <avr/wdt.h>, then wdt_enable(WDTO_2S); and wdt_reset();'],
  [/^WDT\.h$/, b => isPico(b) && 'This library is for the Arduino Uno R4. The watchdog needs no file here: rp2040.wdt_begin(2000); and rp2040.wdt_reset();'],
  [/^Arduino_FreeRTOS\.h$/, b => isPico(b) && 'Here the files have other names: #include <FreeRTOS.h> and #include <task.h>.'],
  [/^freertos\/\w+\.h$/, b => isR4(b) && 'Here one line is enough: #include <Arduino_FreeRTOS.h>'],
  [/^freertos\/\w+\.h$/, b => isPico(b) && 'Here the files have no folder: #include <FreeRTOS.h> and #include <task.h>.'],
  [/^(esp_sleep|driver\/rtc_io)\.h$/, b => b.chip.arch === 'avr' && 'This chip sleeps in another way: see the library Low-Power, or #include <avr/sleep.h>.'],
  [/^ESP_I2S\.h$|^driver\/i2s/, b => isPico(b) || isR4(b) ? `ESP_I2S and driver/i2s belong to the ESP32. ${other}` : `The ${b.chip.name} has no I2S for sound. ${other}`],
  [/^(vector|string|map|list|set|array|deque|queue|functional|memory|algorithm|iostream|sstream|utility|tuple|optional|atomic|mutex|thread|chrono|cstdint|cstring|cmath|cstdio|cstdlib)$/, b => b.chip.arch === 'avr' && 'The compiler for this chip has no standard library of C++, so there is no std::vector and no std::string. Use an array, and String or char.'],
  [/^(esp_|esp32|driver\/|hal\/|soc\/|rom\/|freertos\/|nvs|sdkconfig|USB)/, b => `This file belongs to the ESP32. The ${b.name} has another chip. ${other}`]
];
/** What to do about an #include line, or ''. */
export const headerForOthers = (name, board) => { for (const [sign, say] of headers) if (sign.test(name)) { const text = say(board); if (text) return text; } return ''; };

/** Names and functions: [sign in the message of the compiler, what to say, a second sign in the line of the sketch]. */
const names = b => {
  const { chip } = b, avr = chip.arch === 'avr', pico = isPico(b), r4 = isR4(b), only = `belongs to the ESP32. The ${b.name} has another chip.`, net = `The ${b.name} has no Wi-Fi, so it does not know the time or other computers. ${other}`;
  return [
    (avr || r4) && [/no member named 'printf'/, 'Serial.printf() does not exist on this board. Print one piece after the other: Serial.print("Value: "); Serial.println(value);'],
    avr && [/'?Serial[123]'? was not declared/, `The ${b.name} has only one serial port, and the Serial Monitor uses it. For another device use the library SoftwareSerial: #include <SoftwareSerial.h> and SoftwareSerial port(10, 11); That is RX, TX.`],
    r4 && [/'?Serial[23]'? was not declared/, `The ${b.name} has Serial for the USB socket and Serial1 at the pins 0 (RX) and 1 (TX). For one more device use the library SoftwareSerial: #include <SoftwareSerial.h> and SoftwareSerial port(10, 11); That is RX, TX.`],
    r4 && [/no matching function for call to '(UART|_?SerialUSB|arduino::HardwareSerial)::begin/, 'Here begin() takes no pins. Serial1 is always at 0 (RX) and 1 (TX): write only the speed, for example Serial1.begin(9600);'],
    r4 && [/'(analogWriteFrequency|analogWriteFreq)' was not declared/, 'On this board, nobody can choose the frequency of analogWrite() with one line. Leave this line out.'],
    r4 && [/'(analogSetAttenuation|analogSetPinAttenuation|ADC_\w+db)' was not declared/, 'On this board, analogRead() measures from 0 to 5 V. Leave this line out.'],
    r4 && [/'(dacWrite|DAC\d)' was not declared/, 'The real analog output of this board is the pin A0: analogWrite(A0, value); with a value from 0 to 255.'],
    r4 && [/'(touchRead|touchAttachInterrupt\w*|T\d)' was not declared/, `touchRead() ${only} Use a button, or a touch sensor with a chip of its own (TTP223).`],
    r4 && b.wireless && [/'(configTime|configTzTime|getLocalTime|WiFi|WiFiClient|WiFiUDP|HTTPClient|WebServer)' (was not|does not)/, 'The library for Wi-Fi is another one on this board: #include <WiFiS3.h>. It has no configTime() and no WebServer: WiFi.getTime() gives the seconds since 1970, and WiFiServer answers a browser.'],
    r4 && [/'(class )?CWifi' has no member named/, 'WiFiS3 has fewer functions than the Wi-Fi of the ESP32. Leave WiFi.mode() out. Write WiFi.beginAP(name, password) for softAP(), and WiFi.status() == WL_CONNECTED for isConnected().'],
    r4 && [/'ESP' was not declared/, 'ESP belongs to the ESP32. Here NVIC_SystemReset(); starts the board again.'],
    r4 && [/'(xTask\w+|vTask\w+|xQueue\w+|xSemaphore\w+|TaskHandle_t|QueueHandle_t|SemaphoreHandle_t|pdMS_TO_TICKS|portMAX_DELAY|portTICK_PERIOD_MS)' (was not|does not)/, 'Tasks need a line at the top of the sketch here: #include <Arduino_FreeRTOS.h>. There is one processor core, so use xTaskCreate() and not xTaskCreatePinnedToCore(). At the end of setup() write vTaskStartScheduler();'],
    avr && [/no matching function for call to '(HardwareSerial|Serial_)::begin/, 'Here Serial.begin() takes only the speed, for example Serial.begin(9600); The pins of Serial are always 0 and 1.'],
    pico && [/no matching function for call to '(?:arduino::)?(TwoWire)::(begin|setPins)/, () => 'Here Wire.begin() takes no pins. Write Wire.setSDA(4); Wire.setSCL(5); and then Wire.begin(); These are the usual pins, so without the first two lines it is the same.'],
    pico && [/no matching function for call to '(SPIClass\w*|\w+::SPIClass\w*|HardwareSPI)::begin/, () => 'Here SPI.begin() takes no pins. Write SPI.setSCK(18); SPI.setMOSI(19); SPI.setMISO(16); and then SPI.begin(); These are the usual pins, so without the first three lines it is the same.'],
    pico && [/no matching function for call to 'Serial(UART|PIO)::begin/, () => 'Here begin() takes no pins. Serial1 is at GP0 (TX) and GP1 (RX), and Serial2 at GP8 (TX) and GP9 (RX): write only the speed, for example Serial2.begin(9600); For other pins, call Serial2.setTX(4); and Serial2.setRX(5); first.'],
    isPicoW(b) && [/'(class )?WiFiClass' has no member named '(setAutoReconnect|reconnect)'/, `The ${b.name} does not connect again by itself. Leave this line out, and call WiFi.begin(name, password); again when WiFi.status() is not WL_CONNECTED.`],
    isPicoW(b) && [/'(class )?WiFiClass' has no member named 'setSleep'/, 'Here it is WiFi.noLowPowerMode(); without a number.'],
    isPicoW(b) && [/'(class )?WiFiClass' has no member named '(\w+)'/, m => `WiFi.${m[2]}() belongs to the ESP32. The Wi-Fi library of the ${b.name} has fewer functions. Leave this line out.`],
    isPicoW(b) && [/'WIFI_AUTH_\w+' was not declared/, 'This name belongs to the ESP32. Here an open network is ENC_TYPE_NONE, and one with WPA2 is ENC_TYPE_CCMP.'],
    isPicoW(b) && [/'(getLocalTime|configTzTime)' was not declared|macro ['"]configTime['"] requires 4 arguments/, 'The time from the internet has other names here: NTP.begin("pool.ntp.org"); and NTP.waitSet(); after the Wi-Fi is there. Then time(nullptr) gives the seconds since 1970. For your time zone write setenv("TZ", "EST5EDT,M3.2.0,M11.1.0", 1); and tzset(); first.'],
    pico && [/'analogWriteFrequency' was not declared/, 'Here it is analogWriteFreq(1000); without a pin: the frequency is the same for all pins.'],
    pico && [/'(analogSetAttenuation|analogSetPinAttenuation|ADC_\w+db)' was not declared/, 'On this board, analogRead() always measures from 0 to 3.3 V. Leave this line out.'],
    pico && [/'(ESP)' was not declared/, 'ESP belongs to the ESP32. Here it is rp2040: rp2040.reboot(); starts the board again, and rp2040.getFreeHeap() gives the free memory.'],
    pico && [/'(xTaskCreatePinnedToCore)' was not declared/, 'xTaskCreatePinnedToCore() belongs to the ESP32. Here write xTaskCreate() without the last number. For the second core, a Pico also has setup1() and loop1().'],
    pico && [/'(xTask\w+|vTask\w+|xQueue\w+|xSemaphore\w+|TaskHandle_t|QueueHandle_t|SemaphoreHandle_t|portMUX_\w+|pdMS_TO_TICKS|portMAX_DELAY|portTICK_PERIOD_MS)' (was not|does not)/, 'Tasks need two lines at the top of the sketch here: #include <FreeRTOS.h> and #include <task.h>. For queues also #include <queue.h>, and for semaphores #include <semphr.h>.'],
    [/'(ledc\w+)' was not declared/, `ledcAttach(), ledcWrite() and the others belong to the ESP32. Here write analogWrite(pin, value); with a value from 0 to 255${chip.pwm ? `. It works at ${pinsInWords(chip.pwm, b)}` : ''}.`],
    avr && [/'analogWrite(Frequency|Resolution)' was not declared/, 'Here analogWrite() always takes 0 to 255, and nobody can choose its frequency. Leave this line out.'],
    avr && [/'(analogReadResolution|analogSetAttenuation|analogSetPinAttenuation|ADC_\w+db)' was not declared/, 'On this board, analogRead() always gives 0 to 1023, for 0 to 5 V. Leave this line out.'],
    [/'analogReadMilliVolts' was not declared/, avr || pico || r4 ? `analogReadMilliVolts() belongs to the ESP32. Here write: long millivolts = analogRead(A0) * ${pico ? 3300 : 5000}L / 1023;` : `analogReadMilliVolts() ${only}`],
    [/'(dacWrite|dacDisable|DAC\d)' was not declared/, `The ${chip.name} has no real analog outputs. Use analogWrite(): that is PWM.`],
    [/'(touchRead|touchAttachInterrupt\w*|T\d)' was not declared/, `The ${chip.name} has no touch pins. Use a button, or a touch sensor with a chip of its own (TTP223).`],
    [/'(IRAM_ATTR|DRAM_ATTR|RTC_DATA_ATTR|ICACHE_RAM_ATTR)' |(expected (initializer|constructor)|expected ',' or ';') before '(pressed|\w+)'/, 'IRAM_ATTR and RTC_DATA_ATTR belong to the ESP32. Leave the word out.', /\b(IRAM_ATTR|DRAM_ATTR|RTC_DATA_ATTR|ICACHE_RAM_ATTR)\b/],
    [/'(xTask\w+|vTask\w+|xQueue\w+|xSemaphore\w+|TaskHandle_t|QueueHandle_t|SemaphoreHandle_t|portMUX_\w+|pdMS_TO_TICKS|portMAX_DELAY|portTICK_PERIOD_MS)' (was not|does not)/, `Tasks (FreeRTOS) belong to the ESP32. The ${chip.name} has one processor core and does one thing after the other. Use millis() in loop() for several jobs.`],
    [/'(timerBegin|timerAttachInterrupt|timerAlarm\w*|hw_timer_t)' (was not|does not)/, `The timer functions of the ESP32 do not exist here. Use millis()${avr ? ', or the library TimerOne' : ''}.`],
    [/'ESP' was not declared/, avr ? 'ESP belongs to the ESP32. To restart this board from the sketch: #include <avr/wdt.h>, then wdt_enable(WDTO_15MS); while (true) {}' : `ESP ${only}`],
    [/'(configTime|configTzTime|getLocalTime|WiFi|WiFiClient|WiFiUDP|HTTPClient|WebServer)' (was not|does not)/, noAir(b) && net],
    [/'(rgbLedWrite|neopixelWrite|RGB_BUILTIN)' was not declared/, `This function is for the light of an ESP32 board. Use the library Adafruit NeoPixel.`],
    [/'(LED_RED|LED_GREEN|LED_BLUE)' was not declared/, `The ${b.name} does not have these names. Its light is LED_BUILTIN.`],
    [/'D(\d+)' was not declared/, m => `Here a sketch writes only the number: ${m[1]}, and not D${m[1]}.`],
    [/'(log_[eiwdv]|esp_\w+|ESP_\w+|gpio_\w+|GPIO_NUM_\d+|rtc_\w+|psram\w*|ps_malloc|heap_caps_\w+|temperatureRead|hallRead|getCpuFrequencyMhz|setCpuFrequencyMhz|btStart|btStop|rmt\w+|pcnt_\w+|sigmaDelta\w+)' (was not|does not)/, m => `${m[1]} ${only}`],
    avr && [/requires #include <initializer_list>/, 'The compiler for this chip does not know a list inside of the for line. Write the list first: const int pins[] = {4, 5, 6}; and then for (int pin : pins)'],
    avr && [/of 'std'|'std' (does not name|has not been declared|is not a)|'std::/, 'The compiler for this chip has no standard library of C++, so there is no std::string. Use String or char.'],
    r4 && [/no matching function for call to '(?:arduino::)?(TwoWire|SPIClass|ArduinoSPI)::begin|has no member named 'setPins'/, `On this board, I2C and SPI have fixed pins: SDA is A4, SCL is A5, SCK is ${b.pins.D13 ? 'D13' : '13'}, MISO is ${b.pins.D12 ? 'D12' : '12'} and MOSI is ${b.pins.D11 ? 'D11' : '11'}. Write Wire.begin(); and SPI.begin(); without numbers.`],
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

/** The sketch can be built, but it will do something else than on an ESP32: warnings [{ file, line, text }]. Only where the number of the pin can be read in the sketch. room: how many bytes the board has for files. */
export function careful(files, board, room = 0) {
  const { chip } = board, all = Object.entries(files).filter(([f]) => /\.(ino|h|cpp)$/.test(f)).map(([f, t]) => [f, blank(t)]), code = all.map(([, t]) => t).join('\n'), said = new Set(), out = [];
  const values = new Map([...code.matchAll(/^\s*(?:#\s*define\s+(\w+)\s+(\w+)|(?:(?:static|const|constexpr)\s+)+(?:int|byte|uint8_t|short|unsigned|long)\s+(\w+)\s*=\s*(\w+)\s*;)/gm)].map(m => [m[1] || m[3], m[2] || m[4]]));
  /** The pin behind a word in the sketch, or undefined. */
  const pin = word => { for (let i = 0; i < 4 && values.has(word); i++) word = values.get(word); return /^\d+$/.test(word) ? behind(+word, board) : board.names[word]; };
  const each = (pattern, bad, say) => { for (const [file, text] of all) for (const m of text.matchAll(pattern)) { const n = pin(m[1]); if (n === undefined || !bad(n) || said.has(say(n))) continue; said.add(say(n)); out.push({ file, line: text.slice(0, m.index).split('\n').length, kind: 'warning', text: say(n) }); } };
  const pwm = range(chip.pwm), wake = range(chip.interrupts), name = n => { const k = pinOf(n, board) ?? n; return /^\d/.test(k) ? `Pin ${k}` : k; };
  if (chip.pwm) each(/\banalogWrite\s*\(\s*(\w+)\s*,/g, n => !pwm.includes(n) && !range(chip.dac).includes(n), n => `${name(n)} of the ${board.name} cannot do PWM. analogWrite() only switches it on or off there: off for 0 to 127, on for 128 to 255. Use ${pinsInWords(chip.pwm, board)}.`);
  if (chip.interrupts) each(/\battachInterrupt\s*\(\s*(?:digitalPinToInterrupt\s*\(\s*)(\w+)\s*\)/g, n => !wake.includes(n), n => `attachInterrupt() does nothing at ${name(n).replace('Pin', 'pin')} of the ${board.name}. Use ${pinsInWords(chip.interrupts, board)}.`);
  const find = (sign, text) => { for (const [file, t] of all) { const at = t.search(sign); if (at >= 0) return out.push({ file, line: t.slice(0, at).split('\n').length, kind: 'warning', text }); } };
  // On a Pico without a W, the package builds a sketch with Wi-Fi too, and it never gets a connection. On one with a W, it is Bluetooth and Arduino Cloud.
  const air = isPico(board) && all.flatMap(([file]) => files[file].split('\n').map((l, i) => ({ file, line: i + 1, name: /^\s*#\s*include\s*[<"]([^>"]+)[>"]/.exec(l)?.[1] }))).find(({ name }) => name && !(name in files) && (noAir(board) ? headers.slice(0, AIR).some(([sign]) => sign.test(name)) : /^(SerialBT|BLE|(Keyboard|Mouse|Joystick)(BT|BLE)|Bluetooth(Audio|HCI|HIDMaster)|BTstackLib|ArduinoBLE|ArduinoIoTCloud)\.h$/.test(name)));
  if (air) out.push({ file: air.file, line: air.line, kind: 'warning', text: headerForOthers(air.name, board) });
  if (isPicoW(board) && room < 512 * 1024) for (const [file] of all) { const at = files[file].split('\n').findIndex(l => /^\s*#\s*include\s*[<"](ArduinoOTA|HTTPUpdate\w*|PicoOTA|Updater)\.h[>"]/.test(l)); if (at >= 0) { out.push({ file, line: at + 1, kind: 'warning', text: `An update over Wi-Fi does not work now: the ${board.name} keeps the new sketch in its area for files first, and this area is too small. Click the board in the circuit, open "Tools", and choose a Flash Size with FS: 1MB. For a real board, the Arduino IDE has the same menu under Tools.` }); break; } }
  if (isPicoW(board) && /\b(beginAP|softAP)\s*\(/.test(code) && !/\bWiFi\s*\.\s*begin\s*\(/.test(code)) find(/\bWiFi\s*\.\s*localIP\s*\(/, `In its own network, WiFi.localIP() of the ${board.name} gives no address. Write WiFi.softAPIP().`);
  if (isPico(board) && !room) find(/\bLittleFS\s*\.\s*begin\s*\(/, 'LittleFS.begin() fails now, because the board has no room for files. Click the board in the circuit, open "Tools", and choose a Flash Size with FS, for example 64KB. For a real board, the Arduino IDE has the same menu under Tools.');
  if ((isPico(board) || isR4(board)) && /\banalogRead\s*\(/.test(code) && !/\banalogReadResolution\s*\(/.test(code)) find(/\b409[56](\.0*f?)?\b/, `analogRead() gives 0 to 1023 on the ${board.name}, and not 0 to 4095 as on the ESP32. Write 1023 here, or analogReadResolution(12); in setup().`);
  if (chip.arch === 'avr' && /\banalogRead\s*\(/.test(code)) for (const [file, text] of all) { const at = text.search(/\b409[56](\.0*f?)?\b/); if (at >= 0 && !said.has('4095')) { said.add('4095'); out.push({ file, line: text.slice(0, at).split('\n').length, kind: 'warning', text: `analogRead() gives 0 to 1023 on the ${board.name}, and not 0 to 4095 as on the ESP32. Write 1023 here.` }); } }
  return out;
}
