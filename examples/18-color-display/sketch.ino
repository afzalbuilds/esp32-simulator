// Draw with a joystick on a color display. The display uses the SPI bus: SCK 18, MOSI 23.
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>

Adafruit_ILI9341 tft(5, 2, 4);   // CS, DC, reset

const int JOY_X = 34, JOY_Y = 35, JOY_BUTTON = 32;
const uint16_t colors[] = {ILI9341_YELLOW, ILI9341_GREEN, ILI9341_CYAN, ILI9341_RED};
int color = 0;
float x = 160, y = 130;
bool wasPressed = false;

void setup() {
  Serial.begin(115200);
  pinMode(JOY_BUTTON, INPUT_PULLUP);
  tft.begin();
  tft.setRotation(1);   // 320 wide, 240 high
  tft.fillScreen(ILI9341_NAVY);
  tft.setTextColor(ILI9341_WHITE);
  tft.setTextSize(2);
  tft.setCursor(10, 10);
  tft.print("Draw with the joystick");
  Serial.println("Ready");
}

void loop() {
  x += (analogRead(JOY_X) - 2048) / 500;
  y += (analogRead(JOY_Y) - 2048) / 500;
  x = constrain(x, 6, 313);
  y = constrain(y, 40, 233);
  tft.fillCircle(x, y, 5, colors[color]);

  bool pressed = digitalRead(JOY_BUTTON) == LOW;
  if (pressed && !wasPressed) {
    color = (color + 1) % 4;
    Serial.printf("Color %d\n", color + 1);
  }
  wasPressed = pressed;
  delay(20);
}
