// A color mixer: one slider for red, one for green and one for blue. The light on the Arduino Nano ESP32 shows the mix.
// This board has names for its pins: D0 to D13 and A0 to A7. Use the names. The number 2 means D2 here, and not GPIO 2 as on other boards.

const int SLIDER[] = {A0, A1, A2};
const int LIGHT[] = {LED_RED, LED_GREEN, LED_BLUE};   // three lights in one
const int BUTTON = D2;

int color[3];                  // red, green and blue, each from 0 to 255
bool wasPressed = false;

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  Serial.println("Mix a color, then press the button");
}

void loop() {
  for (int i = 0; i < 3; i++) {
    color[i] = analogRead(SLIDER[i]) / 16;            // the slider gives 0 to 4095, and a color has 0 to 255
    analogWrite(LIGHT[i], 255 - color[i]);            // these lights are on at LOW, so 255 is dark
  }

  bool pressed = digitalRead(BUTTON) == LOW;
  if (pressed && !wasPressed) {
    Serial.printf("The code of this color for a web page: #%02X%02X%02X\n", color[0], color[1], color[2]);
    delay(50);                                        // a button bounces
  }
  wasPressed = pressed;
  delay(10);
}
