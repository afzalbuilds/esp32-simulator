// An LED ring with WS2812 LEDs ("NeoPixel"), and a rotary encoder that changes the color.
#include <Adafruit_NeoPixel.h>

const int CLK = 25, DT = 33, BUTTON = 32, RING = 4, LEDS = 16;
Adafruit_NeoPixel ring(LEDS, RING, NEO_GRB + NEO_KHZ800);

volatile int position = 0;
bool on = true, wasPressed = false;
int shown = -1;

// CLK falls once for every click of the knob. DT says in which direction it was turned.
void IRAM_ATTR turned() {
  position += digitalRead(DT) == HIGH ? 1 : -1;
}

void show() {
  ring.clear();
  if (on) {
    for (int i = 0; i < LEDS; i++) {
      ring.setPixelColor(i, ring.ColorHSV(position * 4096 + i * 1500));
    }
  }
  ring.show();
}

void setup() {
  Serial.begin(115200);
  pinMode(CLK, INPUT);
  pinMode(DT, INPUT);
  pinMode(BUTTON, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(CLK), turned, FALLING);
  ring.begin();
  ring.setBrightness(80);
}

void loop() {
  if (position != shown) {
    shown = position;
    Serial.printf("Position %d\n", shown);
    show();
  }
  bool pressed = digitalRead(BUTTON) == LOW;
  if (pressed && !wasPressed) {
    on = !on;
    Serial.println(on ? "Ring on" : "Ring off");
    show();
  }
  wasPressed = pressed;
  delay(10);
}
