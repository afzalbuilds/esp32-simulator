// Writes one line every two seconds into a file. A table program can open it, because the values have a comma between them.
#include <DHT.h>
#include <SD.h>

DHT dht(32, DHT22);

void setup() {
  Serial.begin(115200);
  dht.begin();
  if (!SD.begin(5)) {   // the CS pin
    Serial.println("No card, or a wire is wrong");
    while (true) delay(1000);
  }
  Serial.printf("Card with %llu MB\n", SD.cardSize() / (1024 * 1024));

  if (!SD.exists("/log.csv")) {
    File file = SD.open("/log.csv", FILE_WRITE);
    file.println("seconds,celsius,humidity");
    file.close();
  }
}

void loop() {
  delay(2000);
  float t = dht.readTemperature(), h = dht.readHumidity();
  if (isnan(t) || isnan(h)) return;

  File file = SD.open("/log.csv", FILE_APPEND);   // write at the end of the file
  if (!file) {
    Serial.println("Cannot write");
    return;
  }
  file.printf("%lu,%.1f,%.1f\n", millis() / 1000, t, h);
  Serial.printf("%.1f C written, the file has %u bytes\n", t, (unsigned)file.size());
  file.close();   // now it is really on the card
}
