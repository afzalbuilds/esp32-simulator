// The Arduino Uno R4 WiFi has a matrix of 12 x 8 red lights on the board.
// This sketch shows a heart that beats. Press the button to see the next picture.
// (Wi-Fi of this board does not work in the simulator yet. This sketch does not use it.)
#include <Arduino_LED_Matrix.h>

ArduinoLEDMatrix matrix;
const int BUTTON = 2;

// A picture is 8 rows of 12 lights. 1 is on, 0 is off.
byte bigHeart[8][12] = {
  { 0,0,0,0,0,0,0,0,0,0,0,0 },
  { 0,0,0,1,1,0,0,1,1,0,0,0 },
  { 0,0,1,1,1,1,1,1,1,1,0,0 },
  { 0,0,1,1,1,1,1,1,1,1,0,0 },
  { 0,0,0,1,1,1,1,1,1,0,0,0 },
  { 0,0,0,0,1,1,1,1,0,0,0,0 },
  { 0,0,0,0,0,1,1,0,0,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 }
};
byte smallHeart[8][12] = {
  { 0,0,0,0,0,0,0,0,0,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 },
  { 0,0,0,0,1,0,0,1,0,0,0,0 },
  { 0,0,0,0,1,1,1,1,0,0,0,0 },
  { 0,0,0,0,0,1,1,0,0,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 }
};
byte smiley[8][12] = {
  { 0,0,0,0,0,0,0,0,0,0,0,0 },
  { 0,0,0,1,1,0,0,1,1,0,0,0 },
  { 0,0,0,1,1,0,0,1,1,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 },
  { 0,0,1,0,0,0,0,0,0,1,0,0 },
  { 0,0,0,1,0,0,0,0,1,0,0,0 },
  { 0,0,0,0,1,1,1,1,0,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 }
};
byte arrow[8][12] = {
  { 0,0,0,0,0,0,0,0,0,0,0,0 },
  { 0,0,0,0,0,0,1,0,0,0,0,0 },
  { 0,0,0,0,0,0,0,1,0,0,0,0 },
  { 0,0,1,1,1,1,1,1,1,1,0,0 },
  { 0,0,0,0,0,0,0,1,0,0,0,0 },
  { 0,0,0,0,0,0,1,0,0,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 }
};

int picture = 0;                     // 0: heart, 1: smiley, 2: arrow
bool wasPressed = false;
unsigned long lastBeat = 0;
bool isBig = true;

void show() {
  // renderBitmap(picture, rows, columns)
  if (picture == 0 && isBig) matrix.renderBitmap(bigHeart, 8, 12);
  if (picture == 0 && !isBig) matrix.renderBitmap(smallHeart, 8, 12);
  if (picture == 1) matrix.renderBitmap(smiley, 8, 12);
  if (picture == 2) matrix.renderBitmap(arrow, 8, 12);
}

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  pinMode(BUTTON, INPUT_PULLUP);     // the button connects the pin to GND, so pressed is LOW
  matrix.begin();
  show();
  Serial.println("Ready");
}

void loop() {
  bool isPressed = digitalRead(BUTTON) == LOW;
  if (isPressed && !wasPressed) {    // count only at the start of a press
    picture = (picture + 1) % 3;
    isBig = true;
    lastBeat = millis();
    show();
    Serial.print("Picture ");
    Serial.println(picture);
  }
  wasPressed = isPressed;

  // the heart beats: every half second it changes its size. No long delay(), so the button works at any time
  if (picture == 0 && millis() - lastBeat >= 500) {
    lastBeat = millis();
    isBig = !isBig;
    show();
  }
  delay(20);                         // this also hides the bouncing of the button
}
