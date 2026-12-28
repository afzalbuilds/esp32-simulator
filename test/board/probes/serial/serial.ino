// The serial ports. Serial1 sends to itself: inside of the chip, or with a wire in the usual way of the simulator (see compare.mjs).
#include "probe.h"
#ifdef ESP32_SIMULATOR
#define uart_set_loop_back(port, on)
#else
#include <driver/uart.h>
#endif
static void put(const char *text) { while (Serial1.available()) Serial1.read(); Serial1.print(text); Serial1.flush(); delay(10); }
void setup() {
  begin(); num("write.room", Serial.availableForWrite()); num("baud", Serial.baudRate());
  Serial1.begin(9600, SERIAL_8N1, PIN_A, PIN_B); uart_set_loop_back(UART_NUM_1, true); delay(10); while (Serial1.available()) Serial1.read();
  num("empty.read", Serial1.read()); num("empty.peek", Serial1.peek()); put("hello"); num("available", Serial1.available()); num("peek", Serial1.peek()); num("read", Serial1.read()); say("readString", "%s", Serial1.readString().c_str());
  Serial1.setTimeout(200); uint32_t t = millis(); Serial1.readString(); num("timeout", millis() - t); num("timeout.get", Serial1.getTimeout()); put("42 -7,3.5x"); num("parseInt", Serial1.parseInt()); num("parseInt.2", Serial1.parseInt()); num("parseFloat", Serial1.parseFloat(), 2); put("abc\ndef\n"); say("until", "%s|%s", Serial1.readStringUntil('\n').c_str(), Serial1.readStringUntil('\n').c_str()); t = millis(); num("parseInt.none", Serial1.parseInt()); num("parseInt.waits", millis() - t);
  put("xxOKyy"); say("find", "%d %d", Serial1.find("OK"), Serial1.available()); char b[10]; put("12345678901234"); num("readBytes", Serial1.readBytes(b, 5)); num("left", Serial1.available());
  t = micros(); Serial1.write('U'); Serial1.flush(); num("9600.byte.us", micros() - t); num("9600.baud", Serial1.baudRate()); Serial1.end(); num("ended.available", Serial1.available());
  Serial1.setRxBufferSize(512); Serial1.begin(115200, SERIAL_8N1, PIN_A, PIN_B); uart_set_loop_back(UART_NUM_1, true); delay(5); while (Serial1.available()) Serial1.read(); for (int i = 0; i < 1000; i++) Serial1.write('x'); Serial1.flush(); delay(20); num("overflow", Serial1.available()); while (Serial1.available()) Serial1.read();
  volatile static int events = 0; Serial1.onReceive([] { events = events + 1; }); put("event"); delay(20); say("onReceive", "%s", events > 0 ? "called" : "never"); num("onReceive.data", Serial1.available()); Serial1.end();
  Serial2.begin(300); num("300.baud", Serial2.baudRate()); Serial2.end(); Serial2.begin(2000000); num("2000000.baud", Serial2.baudRate()); Serial2.end();
  Serial.println("#send me: 123,abc and a line end"); uint32_t wait = millis(); while (!Serial.available() && millis() - wait < 8000) delay(1); say("host.int", "%ld", Serial.parseInt()); say("host.line", "%s", Serial.readStringUntil('\n').c_str()); finish();
}
void loop() { delay(1000); }
