// Many sketches on the internet are older than version 3 of the ESP32 package, or they are for another board. The compiler
// only says that a name is unknown. These sentences say what to write instead. They are true for the Arduino IDE, too.
import { range } from '../parts/boards/chips.mjs';
import { pinsInWords } from '../parts/boards/index.mjs';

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
/** The same for boards with a newer chip: most sketches are written for the first ESP32, and these chips do not have everything of it. */
const onBoard = b => {
  const { chip } = b, rx = b.printed.get(b.names.RX), tx = b.printed.get(b.names.TX), wake = chip.wake.gpio && !chip.wake.ext1 ? 'esp_deep_sleep_enable_gpio_wakeup(1ULL << D1, ESP_GPIO_WAKEUP_GPIO_LOW);' : 'esp_sleep_enable_ext1_wakeup(1ULL << D1, ESP_EXT1_WAKEUP_ANY_LOW);';
  return [
    !b.led && [/\bLED_BUILTIN\b/, `The ${b.name} has no LED for the sketch. Connect one with a pin and use its name, for example D10.`],
    !chip.dac && [/\b(dacWrite|dacDisable|DAC[12])\b/, `The ${chip.name} has no real analog outputs. Use analogWrite(): that is PWM.`],
    !range(chip.touch).length && [/\b(touchRead|touchAttachInterrupt\w*|touchDetachInterrupt|touchSleepWakeUpEnable|esp_sleep_enable_touchpad_wakeup|T\d+)\b/, `The ${chip.name} has no touch pins.`],
    chip.uart.length < 3 && [/'?Serial2\b/, `The ${chip.name} has no Serial2. For another device use Serial1.begin(9600, SERIAL_8N1, ${rx}, ${tx});`],
    b.usb && [/too many arguments|no matching (member )?function/i, `On this board Serial is the USB socket. It has no pins. For another device use Serial1.begin(9600, SERIAL_8N1, ${rx}, ${tx});`, /\bSerial\.begin\s*\(/],
    !chip.wake.ext0 && [/\besp_sleep_enable_ext0_wakeup\b/, `The ${chip.name} cannot do that. Write ${wake}`],
    !chip.wake.ext1 && [/\b(esp_sleep_enable_ext1_wakeup\w*|ESP_EXT1_WAKEUP_\w+)\b/, `The ${chip.name} cannot do that. Write ${wake}`],
    !chip.counters && [/\bpcnt_\w+/, `The ${chip.name} has no pulse counter. Count with attachInterrupt().`],
    chip.i2c < 2 && [/\bWire1\b/, `The ${chip.name} has only one I2C bus: Wire.`],
    chip.name !== 'ESP32' && [/\bVSPI\b/, 'This chip has other names for SPI. Write FSPI, or use SPI.'],
    !b.numbered && [/\b(D\d+|A\d+)'/, `The ${b.name} has these pins: ${pinsInWords([...b.printed.keys()].filter(n => /^D\d/.test(b.printed.get(n))).join(' '), b)}. Analog: ${Object.keys(b.names).filter(n => /^A\d/.test(n)).join(', ')}.`]
  ].filter(Boolean);
};
/** What a message of the compiler means, or ''. line: this line of the sketch. Some rules have a second sign for it. */
export const explain = (text, board, line = '') => (board && (board.chipId !== 'esp32' || !board.numbered) ? [...onBoard(board), ...names] : names).find(([sign, , code]) => sign.test(text) && (!code || code.test(line)))?.[1] || '';

const headers = {
  'analogWrite.h': 'The ESP32 package has analogWrite() itself. Delete this line.', 'Tone32.h': 'The ESP32 package has tone() itself. Delete this line.',
  'ESP8266WiFi.h': 'This sketch is for the ESP8266. For the ESP32 write #include <WiFi.h>.', 'ESP8266WebServer.h': 'This sketch is for the ESP8266. For the ESP32 write #include <WebServer.h>, and WebServer instead of ESP8266WebServer.',
  'ESP8266HTTPClient.h': 'This sketch is for the ESP8266. For the ESP32 write #include <HTTPClient.h>.', 'ESP8266mDNS.h': 'This sketch is for the ESP8266. For the ESP32 write #include <ESPmDNS.h>.', 'ESPAsyncTCP.h': 'This sketch is for the ESP8266. For the ESP32 write #include <AsyncTCP.h>.',
  'WiFiNINA.h': 'This sketch is for another board. For the ESP32 write #include <WiFi.h>.', 'WiFi101.h': 'This sketch is for another board. For the ESP32 write #include <WiFi.h>.',
  'Servo.h': 'This library does not know the ESP32. Install ESP32Servo and write #include <ESP32Servo.h>.', 'SoftwareSerial.h': 'The ESP32 does not need it, because it has three real serial ports. Use Serial2.begin(9600, SERIAL_8N1, 16, 17).',
  'avr/io.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'avr/interrupt.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'avr/wdt.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'avr/sleep.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'TimerOne.h': 'This library is for an Arduino with another chip. The ESP32 has timerBegin().'
};
/** What to do about an #include line, or ''. */
export const explainHeader = (name, board) => name === 'SoftwareSerial.h' && board && board.chipId !== 'esp32'
  ? `The ${board.chip.name} does not need it, because it has a real serial port for other devices. Use Serial1.begin(9600, SERIAL_8N1, ${board.printed.get(board.names.RX) ?? 'RX pin'}, ${board.printed.get(board.names.TX) ?? 'TX pin'}).` : headers[name] || '';
