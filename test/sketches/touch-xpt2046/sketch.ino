// The touch display with the library XPT2046_Touchscreen: T_IRQ wakes it, and the numbers turn with setRotation().
#include <SPI.h>
#include <XPT2046_Touchscreen.h>
XPT2046_Touchscreen ts(22, 21);   // T_CS, T_IRQ
XPT2046_Touchscreen plain(22);    // the same chip without T_IRQ: it asks every time
void show(const char *name, XPT2046_Touchscreen &t) { TS_Point p = t.getPoint(); Serial.printf("%s %d %d %d\n", name, p.x, p.y, p.z); }
void setup() {
  Serial.begin(115200); SPI.begin(18, 19, 23);
  pinMode(5, OUTPUT); digitalWrite(5, HIGH);   // the display on the same pins sleeps
  ts.begin(); ts.setRotation(1); plain.begin(); plain.setRotation(3); delay(10);
  Serial.printf("Ready %d %d\n", ts.touched(), plain.touched());
}
void loop() {
  static bool was = false; bool now = ts.tirqTouched() && ts.touched();
  if (now && !was) { delay(20); show("one", ts); show("three", plain); }
  if (!now && was) Serial.println("Let go");
  was = now; delay(20);
}
