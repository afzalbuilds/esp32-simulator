// All ways to the light with a chip inside: the names of the package, and a library that needs the number of the GPIO.
// The sketch cannot know which version of the board it runs on, so test.json types the GPIO of the light.
#include <Adafruit_NeoPixel.h>

void step(const char *what) {
  Serial.println(what);
  while (Serial.read() != '\n') delay(5);   // test.json looks at the light, then it types a line
}

void setup() {
  Serial.begin(115200);
  Serial.setTimeout(20000);
  Serial.println("Which GPIO?");
  const int gpio = Serial.readStringUntil('\n').toInt();

  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);
  Serial.printf("LED_BUILTIN %s\n", digitalRead(LED_BUILTIN) ? "HIGH" : "LOW");
  step("White");
  digitalWrite(LED_BUILTIN, LOW);
  Serial.printf("LED_BUILTIN %s\n", digitalRead(LED_BUILTIN) ? "HIGH" : "LOW");
  step("Off");
  rgbLedWrite(gpio, 0, 60, 0);
  step("Green");
  rgbLedWriteOrdered(gpio, LED_COLOR_ORDER_RGB, 0, 60, 0);   // this light wants green first, so it takes the second number for red
  step("Red");

  Adafruit_NeoPixel strip(1, gpio);
  strip.begin();
  strip.setPixelColor(0, 0, 0, 80);
  strip.show();
  step("Blue with a library");

  analogWrite(LED_BUILTIN, 100);
  Serial.println("Done");
}

void loop() { delay(100); }
