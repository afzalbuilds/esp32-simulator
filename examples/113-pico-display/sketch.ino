// An OLED display counts how often you press the button.
// The display uses I2C. On the Pico, SDA is GP4 and SCL is GP5.
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

const int BUTTON = 15;
Adafruit_SSD1306 display(128, 64, &Wire, -1);   // -1: this display has no reset pin

int count = 0;
bool wasPressed = false;

void show() {
  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.print("Button presses");
  display.setTextSize(4);
  display.setCursor(0, 24);
  display.print(count);
  display.display();                 // only now the picture goes to the display
}

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  pinMode(BUTTON, INPUT_PULLUP);     // the button connects the pin to GND, so pressed is LOW

  Wire.setSDA(4);                    // set the pins before Wire.begin()
  Wire.setSCL(5);
  Wire.begin();
  Wire.beginTransmission(0x3C);
  if (Wire.endTransmission() != 0) {
    Serial.println("No display at the address 0x3C. Check the wires.");
  }
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(SSD1306_WHITE);
  show();
  Serial.println("Ready");
}

void loop() {
  bool isPressed = digitalRead(BUTTON) == LOW;
  if (isPressed && !wasPressed) {    // count only at the start of a press
    count++;
    show();
    Serial.printf("Count %d\n", count);
  }
  wasPressed = isPressed;
  delay(20);                         // this also hides the bouncing of the button
}
