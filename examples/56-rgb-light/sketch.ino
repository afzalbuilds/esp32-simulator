// The light on this board has a small chip inside, so it can show every color. You need no other parts and no wires.
// Press the button BOOT on the board: the next color comes.
struct Color { const char *name; uint8_t red, green, blue; };
const Color colors[] = {   // from 0 to 255. The light is very bright: 60 is enough
  {"Red", 60, 0, 0}, {"Green", 0, 60, 0}, {"Blue", 0, 0, 60}, {"Yellow", 60, 40, 0}, {"Purple", 40, 0, 60}
};
const int COUNT = sizeof(colors) / sizeof(colors[0]);
int number = 0;

void show(int n) {
  rgbLedWrite(RGB_BUILTIN, colors[n].red, colors[n].green, colors[n].blue);
  Serial.println(colors[n].name);
}

void setup() {
  Serial.begin(115200);
  pinMode(BOOT_PIN, INPUT_PULLUP);   // LOW while somebody presses it

  // The light also understands HIGH and LOW: white and off.
  digitalWrite(RGB_BUILTIN, HIGH);
  delay(500);
  digitalWrite(RGB_BUILTIN, LOW);
  delay(500);
  show(number);
}

void loop() {
  if (digitalRead(BOOT_PIN) == LOW) {
    number = (number + 1) % COUNT;   // after the last color comes the first one again
    show(number);
    delay(50);                       // a button bounces
    while (digitalRead(BOOT_PIN) == LOW) delay(10);   // wait until you let go
    delay(50);
  }
}

// This sketch also runs on the ESP32-C3-DevKitM-1 and on the ESP32-C6-DevKitC-1.
// On version 1.1 of the ESP32-S3-DevKitC-1, the light is at GPIO 38: write 38 instead of RGB_BUILTIN.
