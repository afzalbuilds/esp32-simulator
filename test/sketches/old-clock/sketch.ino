// The DS1307 without a library: a new one stands still, single registers, 12 hours, its memory, and the pin SQ.
#include <Wire.h>
void put(int at, std::initializer_list<int> list) { Wire.beginTransmission(0x68); Wire.write(at); for (int b : list) Wire.write(b); Wire.endTransmission(); }
void show(const char *what, int at, int count) {
  Wire.beginTransmission(0x68); Wire.write(at); Wire.endTransmission(false); Wire.requestFrom(0x68, count);
  Serial.print(what); while (Wire.available()) Serial.printf(" %02X", Wire.read()); Serial.println();
}
void setup() {
  Serial.begin(115200); Wire.begin(); pinMode(27, INPUT_PULLUP);
  show("new", 0, 8); delay(1200); show("still", 0, 3);
  Serial.printf("SQ %d", digitalRead(27)); put(7, {0x80}); delay(150); Serial.printf(" %d\n", digitalRead(27));
  put(0, {0x58, 0x59, 0x23, 0x04, 0x28, 0x02, 0x28}); show("set", 0, 7);         // 28 February 2028, a leap year, 23:59:58
  delay(2300); show("later", 1, 6);
  put(2, {0x40 | 0x20 | 0x11}); show("eleven at night", 2, 1);                      // 12 hours, PM
  put(2, {0x40 | 0x12}); show("midnight", 2, 1); put(2, {0x00}); show("24 hours", 2, 1);
  put(0x3E, {0xAA, 0xBB, 0x80}); show("round", 0x3E, 3); delay(1200); show("stopped", 0, 1);   // after 3F comes 00: the seconds with CH
  put(0, {0x00}); put(7, {0x10}); delay(300); int falls = 0, last = digitalRead(27);
  for (unsigned long start = millis(); millis() - start < 2400; delay(5)) { int now = digitalRead(27); if (last && !now) falls++; last = now; }
  Serial.printf("falls %s\n", falls == 2 ? "right" : String(falls).c_str());
  put(7, {0x13}); Serial.println("fast");
}
void loop() { delay(10); }
