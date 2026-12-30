// The Arduino Nano R4 has an RGB light on the board: a red, a green and a blue light in one.
// Each press of the button shows the next color.
// Surprise: each of the three lights is ON when the pin is LOW, and OFF when the pin is HIGH.

const int BUTTON = 2;                // D2

int color = 0;
bool wasPressed = false;

// red, green, blue: 1 is on, 0 is off
const int COLORS[][3] = {
  { 0, 0, 0 },   // off
  { 1, 0, 0 },   // red
  { 0, 1, 0 },   // green
  { 0, 0, 1 },   // blue
  { 1, 1, 0 },   // yellow
  { 0, 1, 1 },   // cyan
  { 1, 0, 1 },   // magenta
  { 1, 1, 1 }    // white
};
const char *NAMES[] = { "off", "red", "green", "blue", "yellow", "cyan", "magenta", "white" };

void show() {
  digitalWrite(LEDR, COLORS[color][0] ? LOW : HIGH);
  digitalWrite(LEDG, COLORS[color][1] ? LOW : HIGH);
  digitalWrite(LEDB, COLORS[color][2] ? LOW : HIGH);
  Serial.print("Color: ");
  Serial.println(NAMES[color]);
}

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  pinMode(LEDR, OUTPUT);
  pinMode(LEDG, OUTPUT);
  pinMode(LEDB, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);     // the button connects the pin to GND, so pressed is LOW
  show();
}

void loop() {
  bool isPressed = digitalRead(BUTTON) == LOW;
  if (isPressed && !wasPressed) {    // count only at the start of a press
    color = (color + 1) % 8;
    show();
  }
  wasPressed = isPressed;
  delay(20);                         // this also hides the bouncing of the button
}
