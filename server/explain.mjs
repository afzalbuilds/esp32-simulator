// Many sketches on the internet are older than version 3 of the ESP32 package, or they are for another board. The compiler
// only says that a name is unknown. These sentences say what to write instead. They are true for the Arduino IDE, too.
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
/** What a message of the compiler means, or ''. */
export const explain = text => names.find(([sign]) => sign.test(text))?.[1] || '';

const headers = {
  'analogWrite.h': 'The ESP32 package has analogWrite() itself. Delete this line.', 'Tone32.h': 'The ESP32 package has tone() itself. Delete this line.',
  'ESP8266WiFi.h': 'This sketch is for the ESP8266. For the ESP32 write #include <WiFi.h>.', 'ESP8266WebServer.h': 'This sketch is for the ESP8266. For the ESP32 write #include <WebServer.h>, and WebServer instead of ESP8266WebServer.',
  'ESP8266HTTPClient.h': 'This sketch is for the ESP8266. For the ESP32 write #include <HTTPClient.h>.', 'ESP8266mDNS.h': 'This sketch is for the ESP8266. For the ESP32 write #include <ESPmDNS.h>.', 'ESPAsyncTCP.h': 'This sketch is for the ESP8266. For the ESP32 write #include <AsyncTCP.h>.',
  'WiFiNINA.h': 'This sketch is for another board. For the ESP32 write #include <WiFi.h>.', 'WiFi101.h': 'This sketch is for another board. For the ESP32 write #include <WiFi.h>.',
  'Servo.h': 'This library does not know the ESP32. Install ESP32Servo and write #include <ESP32Servo.h>.', 'SoftwareSerial.h': 'The ESP32 does not need it, because it has three real serial ports. Use Serial2.begin(9600, SERIAL_8N1, 16, 17).',
  'avr/io.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'avr/interrupt.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'avr/wdt.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'avr/sleep.h': 'This sketch is for an Arduino with another chip, for example the Uno.', 'TimerOne.h': 'This library is for an Arduino with another chip. The ESP32 has timerBegin().'
};
/** What to do about an #include line, or ''. */
export const explainHeader = name => headers[name] || '';
