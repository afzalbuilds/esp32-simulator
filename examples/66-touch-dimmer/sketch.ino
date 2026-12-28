// A dimmer on a touch display: slide a finger along the bar, and the LED gets brighter.
// The display and its glass are two chips on one SPI bus: SCK 18, MISO 19, MOSI 23.
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>
#include "touch.h"

Adafruit_ILI9341 tft(5, 2, 4);   // CS, DC, reset
Touch touch(22, 21);             // T_CS, T_IRQ

const int LED = 16;
const int LEFT = 20, TOP = 100, WIDTH = 280, HEIGHT = 60;   // the bar
int percent = 30;

void show() {
  int part = WIDTH * percent / 100;
  tft.fillRect(LEFT, TOP, part, HEIGHT, ILI9341_YELLOW);
  tft.fillRect(LEFT + part, TOP, WIDTH - part, HEIGHT, ILI9341_DARKGREY);
  tft.setCursor(115, 40);
  tft.printf("%3d %%", percent);
  analogWrite(LED, percent * 255 / 100);
}

void setup() {
  Serial.begin(115200);
  tft.begin();
  tft.setRotation(3);            // 320 wide, 240 high, and its pins are at the left
  tft.fillScreen(ILI9341_BLACK);
  tft.setTextColor(ILI9341_WHITE, ILI9341_BLACK);
  tft.setTextSize(3);
  touch.begin();
  // What the glass measures at its left, right, top and bottom edge.
  // Your own display has other numbers. The file touch.h tells you how to find them.
  touch.edges(3700, 200, 3800, 240);
  show();
  Serial.println("Ready");
}

void loop() {
  int x, y;
  if (touch.read(x, y) && y > TOP && y < TOP + HEIGHT) {   // a finger is on the bar
    int now = constrain(map(x, LEFT, LEFT + WIDTH, 0, 100), 0, 100);
    if (now != percent) {
      percent = now;
      show();
      Serial.printf("%d %%\n", percent);
    }
  }
  delay(10);
}
