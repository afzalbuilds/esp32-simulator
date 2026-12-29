// A complete weather station: it measures, shows, saves, and has a web page with a curve.
// The tab "Guide" explains it.
#include <Adafruit_BME280.h>
#include <Adafruit_SSD1306.h>
#include <SD.h>
#include <WebServer.h>
#include <WiFi.h>
#include "arduino_secrets.h"   // name and password of the router

const int BUTTON = 4, CARD = 5;
const unsigned long EVERY = 5000;   // one value in 5 seconds. In real life, take 10 minutes: 600000
const int MOST = 60;                // so many values are in the curve

Adafruit_BME280 bme;
Adafruit_SSD1306 display(128, 64, &Wire);
WebServer server(80);

float now_c, now_h, now_p;          // the newest values: temperature, humidity, pressure
float curve[MOST];
int filled = 0;
bool sensorWorks, cardWorks;
int screen = 0;                     // 0: the values, 1: the address of the web page

// ---------- 1. measure ----------
bool measure() {
  Wire.beginTransmission(0x76);     // ask first: without an answer, the library returns wrong values
  bool answers = Wire.endTransmission() == 0;
  if (!answers) sensorWorks = false;
  else if (!sensorWorks) sensorWorks = bme.begin(0x76);   // also when somebody repairs a wire later
  if (!sensorWorks) return false;
  now_c = bme.readTemperature();
  now_h = bme.readHumidity();
  now_p = bme.readPressure() / 100;
  return true;
}

void remember() {
  if (filled == MOST) {             // the curve is full: the oldest value goes away
    memmove(curve, curve + 1, sizeof(float) * (MOST - 1));
    filled--;
  }
  curve[filled++] = now_c;
}

// ---------- 2. show ----------
void show() {
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  if (screen == 1) {
    display.println("Open this page:");
    display.println();
    display.println("http://" + WiFi.localIP().toString());
    display.println();
    display.println(cardWorks ? "Card: OK" : "Card: missing");
  } else if (!sensorWorks) {
    display.println("No sensor.");
    display.println("Look at its 4 wires.");
  } else {
    display.setTextSize(3);
    display.printf("%.1f", now_c);
    display.setTextSize(1);
    display.println(" C");
    display.setCursor(0, 36);
    display.printf("Humidity %.0f %%\n\n", now_h);
    display.printf("Pressure %.0f hPa", now_p);
  }
  display.display();
}

// ---------- 3. save ----------
void save() {
  if (!cardWorks) return;
  bool first = !SD.exists("/weather.csv");
  File file = SD.open("/weather.csv", FILE_APPEND);
  if (!file) {
    Serial.println("Cannot write on the card");
    cardWorks = false;
    return;
  }
  if (first) file.println("seconds,celsius,humidity,pressure");
  file.printf("%lu,%.1f,%.0f,%.0f\n", millis() / 1000, now_c, now_h, now_p);
  file.close();
}

// ---------- 4. web page ----------
const char PAGE[] = R"(<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width">
  <meta http-equiv="refresh" content="5">
  <title>Weather station</title>
  <style>
    body { font: 18px sans-serif; max-width: 560px; margin: 24px auto; padding: 0 16px; color: #17262e }
    b { font-size: 44px } svg { width: 100%; background: #eef4f6 }
    polyline { fill: none; stroke: #0b6e99; stroke-width: 3 }
  </style>
</head>
<body>
  <h1>Weather station</h1>
  <p><b>TEMP °C</b><br>Humidity HUMI %, pressure PRES hPa</p>
  <svg viewBox="0 0 590 200"><polyline points="LINE"/></svg>
  <p>The curve goes from LOW °C to HIGH °C.</p>
  <p><a href="/weather.csv">All values as a table</a></p>
</body>
</html>)";

void showPage() {
  if (!filled) return server.send(200, "text/plain", "No values yet. Is the sensor connected?");
  float low = curve[0], high = curve[0];
  for (int i = 1; i < filled; i++) {
    low = min(low, curve[i]);
    high = max(high, curve[i]);
  }
  String line;                      // the points of the curve: "x,y x,y …"
  for (int i = 0; i < filled; i++) {
    float part = high > low ? (curve[i] - low) / (high - low) : 0.5;
    line += String(i * 10) + "," + String(190 - part * 180, 0) + " ";
  }
  String page = PAGE;
  page.replace("TEMP", String(now_c, 1));
  page.replace("HUMI", String(now_h, 0));
  page.replace("PRES", String(now_p, 0));
  page.replace("LINE", line);
  page.replace("LOW", String(low, 1));
  page.replace("HIGH", String(high, 1));
  server.send(200, "text/html", page);
}

void sendTable() {
  File file = SD.open("/weather.csv");
  if (!file) return server.send(404, "text/plain", "There is no table. Is the card in its slot?");
  server.streamFile(file, "text/csv");
  file.close();
}

// ---------- everything together ----------
void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) Serial.println("No display at 0x3C");
  display.setTextColor(WHITE);
  cardWorks = SD.begin(CARD);
  if (!cardWorks) Serial.println("No card. The station works without it, but it saves nothing.");

  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  server.on("/", showPage);
  server.on("/weather.csv", sendTable);
  server.begin();
  Serial.println("The station works");
}

void loop() {
  static unsigned long last = -EVERY;
  if (millis() - last >= EVERY) {   // no delay(): the button and the web page must not wait
    last = millis();
    if (measure()) {
      remember();
      save();
      Serial.printf("%.1f C, %.0f %%, %.0f hPa\n", now_c, now_h, now_p);
    } else {
      Serial.println("No sensor at 0x76. Look at its wires.");
    }
    show();
  }

  static bool online = false;
  if (!online && WiFi.status() == WL_CONNECTED) {
    online = true;
    Serial.println("The page is ready: http://" + WiFi.localIP().toString());
  }

  static bool before = HIGH;
  bool button = digitalRead(BUTTON);
  if (button == LOW && before == HIGH) {
    screen = 1 - screen;
    show();
  }
  before = button;

  server.handleClient();
  delay(10);
}
