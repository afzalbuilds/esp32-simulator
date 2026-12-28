// A small timer for the kitchen, with one of the smallest boards. Every press on the button adds ten seconds.
// The numbers on the ESP32-C3 SuperMini are the numbers of the GPIOs: the pin 7 is GPIO 7.
#include <TM1637Display.h>

const int BUTTON = 7;
const int BUZZER = 1;
TM1637Display display(4, 3);   // CLK, DIO

int left = 0;                  // seconds
unsigned long last = 0;
bool wasPressed = false;

void show() {                  // 75 seconds are 1:15 on the display
  display.showNumberDecEx(left / 60 * 100 + left % 60, 0b01000000, true);
}

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);   // on this board, HIGH switches the light off
  display.setBrightness(5);
  show();
  Serial.println("Press the button");
}

void loop() {
  bool pressed = digitalRead(BUTTON) == LOW;
  if (pressed && !wasPressed) {
    if (left == 0) last = millis();  // the first press starts the timer
    left += 10;
    show();
    Serial.printf("%d seconds\n", left);
    delay(50);                       // a button bounces
  }
  wasPressed = pressed;

  if (left > 0 && millis() - last >= 1000) {
    last += 1000;
    left--;
    show();
    if (left == 0) ready();
  }
}

void ready() {                       // three beeps, and the light goes on with each of them
  Serial.println("Ready!");
  for (int i = 0; i < 3; i++) {
    tone(BUZZER, 2000);
    digitalWrite(LED_BUILTIN, LOW);
    delay(250);
    noTone(BUZZER);
    digitalWrite(LED_BUILTIN, HIGH);
    delay(250);
  }
}

// Keep the pins 8 and 9 free if you can: 8 is also the light, and 9 is also the button BOOT.
