// A new sketch over Wi-Fi on an Arduino Uno R4 WiFi: the library OTAUpdate downloads it. All ways, and what goes wrong.
#include <EEPROM.h>
#include <OTAUpdate.h>
#include <WiFiS3.h>

OTAUpdate ota;

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("I am the old sketch.");
  EEPROM.write(3, 42);
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  Serial.print("nothing loaded: "); Serial.print(ota.verify()); Serial.print(" "); Serial.println(ota.update("/update.bin"));
  Serial.println("ready");
}

void install(String page, bool wait) {
  String url = "http://updates.example" + page;
  Serial.print(page + " begin "); Serial.print(ota.begin("/update.bin"));
  int size = wait ? ota.download(url.c_str(), "/update.bin") : ota.startDownload(url.c_str(), "/update.bin"), now = 0, rounds = 0;
  Serial.print(size > 1000 ? " size good" : " size " + String(size));
  while (!wait && size > 0 && (now = ota.downloadProgress()) >= 0 && now < size) { rounds++; delay(5); }
  if (!wait && size > 0) { Serial.print(now == size ? " all came" : " stopped " + String(now)); }
  int wrong = ota.verify();
  Serial.print(" verify "); Serial.println(wrong);
  if (wrong) return;
  Serial.print("wrong name "); Serial.println(ota.update("/other.bin"));
  Serial.println("update");
  ota.update("/update.bin");
  Serial.println("it goes on");
}

void loop() {
  switch (Serial.read()) {
    case 'm': install("/missing", true); break;
    case 't': install("/text", true); break;
    case 'x': install("/text", false); break;
    case 'd': install("/new.ota", true); break;
    case 'n': install("/new.ota", false); break;
    case 'f': Serial.print("firmware "); Serial.println(ota.begin()); break;
  }
}
