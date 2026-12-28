// The XIAO ESP32S3 Sense has a slot for a memory card on the board. So a logger needs no wires for the card.
// It also has a microphone (see the example Voice recorder) and a camera. The simulator has no camera.
#include <SD.h>

const int SLIDER = D0;   // analog pins: D0 to D5, and D8 to D10 when no card is in use
const int CARD = 21;     // the CS pin of the slot. It is also the pin of the orange light, so the light belongs to the card here

void setup() {
  Serial.begin(115200);
  if (!SD.begin(CARD)) {   // the card also uses D8, D9 and D10
    Serial.println("No card in the slot");
    while (true) delay(1000);
  }
  Serial.printf("Card with %llu MB\n", SD.cardSize() / (1024 * 1024));
  File file = SD.open("/values.csv", FILE_WRITE);
  file.println("seconds,percent");
  file.close();
}

void loop() {
  delay(1000);
  // Millivolts are more exact than analogRead(). But a real chip measures only up to about 3100 mV, so there you never see 100 %
  int percent = map(analogReadMilliVolts(SLIDER), 0, 3300, 0, 100);
  File file = SD.open("/values.csv", FILE_APPEND);   // write at the end of the file
  if (!file) {
    Serial.println("Cannot write");
    return;
  }
  file.printf("%lu,%d\n", millis() / 1000, percent);
  file.close();   // now it is really on the card
  Serial.printf("%d %% written\n", percent);
}
