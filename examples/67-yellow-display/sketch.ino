// A small panel on the Cheap Yellow Display. Each button switches one color
// of the light at the back, and the screen gets darker in a dark room.
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>
#include "touch.h"

// The display and its touch panel are on two different SPI buses.
SPIClass screenBus(HSPI), touchBus(VSPI);
Adafruit_ILI9341 screen(&screenBus, 2, 15);   // the bus, DC, CS
Touch touch(33, 36);                          // T_CS, T_IRQ

const int SCREEN_LIGHT = 21;
const int LIGHT_SENSOR = 34;

struct Button { const char *name; int pin; uint16_t color; bool on; };
Button buttons[] = {
  {"Red", 4, ILI9341_RED, false},
  {"Green", 16, ILI9341_GREEN, false},
  {"Blue", 17, ILI9341_BLUE, false}
};
bool wasTouched = false, wasDark = false;

void show(int i) {
  Button &b = buttons[i];
  int x = 10 + i * 105;
  digitalWrite(b.pin, b.on ? LOW : HIGH);     // these lights are on at LOW
  screen.fillRoundRect(x, 70, 90, 120, 10, ILI9341_NAVY);
  screen.fillCircle(x + 45, 110, 22, b.on ? b.color : ILI9341_BLACK);
  screen.setTextColor(ILI9341_WHITE);
  screen.setCursor(x + 45 - 6 * strlen(b.name), 155);
  screen.print(b.name);
}

void showRoom(bool dark) {
  analogWrite(SCREEN_LIGHT, dark ? 40 : 255);
  screen.setTextColor(ILI9341_WHITE, ILI9341_BLACK);
  screen.setCursor(10, 20);
  screen.print(dark ? "The room is dark  " : "The room is bright");
  Serial.println(dark ? "Dark" : "Bright");
}

void setup() {
  Serial.begin(115200);
  screenBus.begin(14, 12, 13, 15);            // SCK, MISO, MOSI, CS
  screen.begin();
  screen.setRotation(1);                      // 320 wide, 240 high
  screen.fillScreen(ILI9341_BLACK);
  screen.setTextSize(2);
  for (int i = 0; i < 3; i++) {
    pinMode(buttons[i].pin, OUTPUT);
    show(i);
  }
  touchBus.begin(25, 39, 32, 33);
  touch.begin(touchBus);
  // What the glass measures at its left, right, top and bottom edge.
  // Your own board has other numbers. The file touch.h tells you more.
  touch.edges(200, 3700, 240, 3800);
  // This sensor gives only small voltages: measure from 0.1 V to 0.95 V.
  analogSetAttenuation(ADC_0db);
  showRoom(false);
}

void loop() {
  int x, y;
  bool isTouched = touch.read(x, y);
  if (isTouched && !wasTouched && y > 70 && y < 190) {
    int i = constrain((x - 5) / 105, 0, 2);
    buttons[i].on = !buttons[i].on;
    show(i);
    Serial.printf("%s %s\n", buttons[i].name, buttons[i].on ? "on" : "off");
  }
  wasTouched = isTouched;

  // More light gives a lower voltage.
  int voltage = analogReadMilliVolts(LIGHT_SENSOR);
  bool isDark = wasDark ? voltage > 90 : voltage > 110;
  if (isDark != wasDark) showRoom(isDark);
  wasDark = isDark;
  delay(20);
}
