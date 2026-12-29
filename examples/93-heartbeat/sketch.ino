// Red and infrared light shine into a finger. With every heartbeat, a little less light comes back.
// This is a toy to learn with. It is not a medical device.
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "MAX30105.h"            // the library for the MAX30105 also knows the MAX30102
#include "heartRate.h"

const int LED = 26;
Adafruit_SSD1306 display(128, 64, &Wire, -1);
MAX30105 sensor;
unsigned long lastBeat = 0, shown = 0;
float perMinute = 0;

void show(const String &big, const String &small) {
  display.clearDisplay();
  display.setTextSize(3);
  display.setCursor(0, 8);
  display.print(big);
  display.setTextSize(1);
  display.setCursor(0, 48);
  display.print(small);
  display.display();
}

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  Wire.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(SSD1306_WHITE);
  if (!sensor.begin(Wire, I2C_SPEED_FAST)) {
    Serial.println("No MAX30102 found. Check the wires.");
    while (true) delay(1000);
  }
  sensor.setup();
}

void loop() {
  long light = sensor.getIR();               // the infrared light that comes back
  if (light == 0) return;                    // there was no new measurement
  if (light < 50000) {
    perMinute = 0;
    lastBeat = 0;
    if (millis() - shown > 1000) { shown = millis(); show("--", "Put a finger on it"); Serial.println("No finger"); }
    return;
  }
  if (checkForBeat(light)) {
    unsigned long now = millis(), time = now - lastBeat;
    if (lastBeat && time > 250 && time < 2000) perMinute = perMinute ? 0.7 * perMinute + 0.3 * 60000 / time : 60000.0 / time;
    lastBeat = now;
    digitalWrite(LED, HIGH);
  }
  if (millis() - lastBeat > 100) digitalWrite(LED, LOW);
  if (perMinute && millis() - shown > 1000) {
    shown = millis();
    show(String(perMinute, 0), "beats per minute");
    Serial.printf("Pulse %.0f\n", perMinute);
  }
}
