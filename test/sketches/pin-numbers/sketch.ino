// On an Arduino Nano ESP32, a number in the sketch is the number of a pin on the board: 9 is D9, and that is GPIO 18.
// With the other choice in the menu "Pin Numbering" it is a GPIO: 9 is D6. test.json looks at the pins themselves. It sends one letter for each part.
#include <SPI.h>
#include <Wire.h>

volatile int pressed = 0;
void IRAM_ATTR press() { pressed = pressed + 1; }

void setup() {
  Serial.begin(115200);
  Serial.printf("D9 %d, A1 %d, LED_BUILTIN %d, LED_RED %d, SDA %d SCL %d, SCK %d MISO %d MOSI %d SS %d, TX %d RX %d, BOOT_PIN %d\n", D9, A1, LED_BUILTIN, LED_RED, SDA, SCL, SCK, MISO, MOSI, SS, TX, RX, BOOT_PIN);
  Serial.printf("D9 is GPIO %d, GPIO 18 is %d\n", digitalPinToGPIONumber(D9), gpioNumberToDigitalPin(18));
}

void loop() {
  if (!Serial.available()) return;
  switch (Serial.read()) {
    case 'a':
      pinMode(9, OUTPUT);
      digitalWrite(9, HIGH);
      Serial.println("9 is HIGH");
      break;
    case 'b':
      digitalWrite(9, LOW);
      digitalWrite(LED_RED, LOW);   // the start program of the board let this light pulse. PWM still has the pin
      Serial.println("No pinMode(), no light");
      break;
    case 'r':
      pinMode(LED_RED, OUTPUT);
      digitalWrite(LED_RED, LOW);   // LOW is on
      Serial.println("Red");
      break;
    case 'c':
      digitalWrite(LED_RED, HIGH);
      pinMode(LED_BUILTIN, OUTPUT);
      digitalWrite(LED_BUILTIN, HIGH);
      analogWrite(LED_BLUE, 0);
      Serial.println("Blue");
      break;
    case 'd':
      analogWrite(LED_BLUE, 255);
      Serial.printf("Slider %d, touch %s\n", (int)round(analogRead(A1) / 409.5), touchRead(A2) > 1000 ? "has big numbers" : "does not work");
      break;
    case 'e':
      pinMode(D2, INPUT_PULLUP);
      attachInterrupt(digitalPinToInterrupt(D2), press, FALLING);
      Serial.println("Press the button");
      while (!pressed) delay(1);
      detachInterrupt(D2);
      Serial.println("Pressed");
      break;
    case 'f':
      Serial1.begin(9600, SERIAL_8N1, D3, D4);   // a wire leads from D4 to D3
      Serial1.print("hello");
      delay(50);
      Serial.printf("Serial1 hears %s\n", Serial1.readStringUntil('o').c_str());
      break;
    case 'g':
      SPI.begin();
      pinMode(SS, OUTPUT);
      digitalWrite(SS, LOW);
      SPI.transfer(0x80 | 0x37 << 1);   // the card reader tells its version
      Serial.printf("SPI hears %02x, SS is %d\n", SPI.transfer(0), SPI.pinSS());
      digitalWrite(SS, HIGH);
      break;
    case 'h':
      Wire.begin();
      Wire.beginTransmission(0x3C);
      Serial.printf("The display answers with %d\n", Wire.endTransmission());
      break;
    case 'i':   // shiftOut() is a function that wants the GPIOs, on every board
      pinMode(D7, OUTPUT);
      pinMode(D8, OUTPUT);
      shiftOut(digitalPinToGPIONumber(D7), digitalPinToGPIONumber(D8), MSBFIRST, 0x01);
      Serial.println("The last bit is 1");
      break;
    case 'j':
      Serial.printf("PSRAM %s, %lu MB, 1000000 bytes %s, 9000000 bytes %s\n", psramFound() ? "found" : "not found", (unsigned long)(ESP.getPsramSize() >> 20), ps_malloc(1000000) ? "fit" : "do not fit", ps_malloc(9000000) ? "fit" : "do not fit");
      break;
    case 'k':
      digitalWrite(30, HIGH);
      Serial.println("30 is no pin");
  }
}
