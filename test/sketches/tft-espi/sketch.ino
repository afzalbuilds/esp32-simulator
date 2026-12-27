// The color display with the library TFT_eSPI. The pins are in the file tft_setup.h.
#include <TFT_eSPI.h>

TFT_eSPI tft;
TFT_eSprite sprite(&tft);

void setup() {
  Serial.begin(115200);
  tft.init();
  tft.setRotation(0);
  tft.fillScreen(TFT_BLUE);
  tft.fillRect(20, 20, 100, 60, TFT_RED);
  tft.setTextColor(TFT_WHITE, TFT_BLACK);
  tft.drawString("Hello", 20, 100, 4);
  tft.drawNumber(1234, 20, 140, 7);
  tft.fillCircle(180, 60, 30, tft.color565(255, 128, 0));
  sprite.createSprite(80, 40);
  sprite.fillSprite(TFT_GREEN);
  sprite.drawCentreString("Sprite", 40, 12, 2);
  sprite.pushSprite(140, 250);
  Serial.printf("Ready after %lu ms\n", millis());
}

void loop() {
  static int x = 0;
  tft.drawFastVLine(x, 310, 8, TFT_YELLOW);
  x = (x + 1) % tft.width();
  delay(5);
}
