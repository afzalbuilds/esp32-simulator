// A color mixer: three sliders for red, green and blue.
// The light on the Arduino Nano ESP32 shows the mix.
// Write the names of the pins: D0 to D13 and A0 to A7. On this board,
// the number 2 means D2, and not GPIO 2 as on other boards.

const int SLIDER[] = {A0, A1, A2};
const int LIGHT[] = {LED_RED, LED_GREEN, LED_BLUE};   // three in one
const int BUTTON = D2;

int color[3];   // red, green and blue: each one from 0 to 255
bool wasPressed = false;

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  Serial.println("Mix a color, then press the button");
}

void loop() {
  for (int i = 0; i < 3; i++) {
    color[i] = analogRead(SLIDER[i]) / 16;   // 4095 becomes 255
    analogWrite(LIGHT[i], 255 - color[i]);   // on at LOW: 255 is dark
  }

  bool pressed = digitalRead(BUTTON) == LOW;
  if (pressed && !wasPressed) {
    Serial.print("The code of this color for a web page: ");
    Serial.printf("#%02X%02X%02X\n", color[0], color[1], color[2]);
    delay(50);   // a button bounces
  }
  wasPressed = pressed;
  delay(10);
}
