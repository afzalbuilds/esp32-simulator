// The touch display with the functions of the library TFT_eSPI, and its pin T_IRQ.
#include <TFT_eSPI.h>

TFT_eSPI tft;
const int IRQ = 21;
volatile int presses = 0;
uint16_t numbers[] = {200, 3500, 240, 3560, 1};

void IRAM_ATTR pressed() { presses = presses + 1; }

void setup() {
  Serial.begin(115200);
  pinMode(IRQ, INPUT);
  attachInterrupt(digitalPinToInterrupt(IRQ), pressed, FALLING);
  tft.init();
  tft.setRotation(1);
  tft.setTouch(numbers);
  tft.fillScreen(TFT_NAVY);
  Serial.printf("Ready, T_IRQ %d\n", digitalRead(IRQ));
}

void loop() {
  static bool was = false;
  int order = Serial.read();
  if (order == 'x') Serial.printf("T_IRQ %d, falls %d\n", digitalRead(IRQ), presses);   // only look, without a measurement
  if (order == '1' || order == '3') {        // the numbers of this glass, as the example Touch_calibrate of the library finds them
    tft.setRotation(order - '0');
    tft.fillScreen(TFT_BLACK);
    Serial.println("Touch the corners");
    tft.calibrateTouch(numbers, TFT_WHITE, TFT_RED, 15);
    Serial.printf("Numbers %d %d %d %d %d\n", numbers[0], numbers[1], numbers[2], numbers[3], numbers[4]);
    tft.fillScreen(TFT_NAVY);
  }
  uint16_t x = 0, y = 0;
  bool is = tft.getTouch(&x, &y);
  if (is) tft.fillCircle(x, y, 4, TFT_YELLOW);
  if (is && !was) {
    uint16_t rawX, rawY;
    tft.getTouchRaw(&rawX, &rawY);
    Serial.printf("Touch %d %d, raw %d %d %d\n", x, y, rawX, rawY, tft.getTouchRawZ());
  }
  if (!is && was) Serial.println("Let go");
  was = is;
  delay(10);
}
