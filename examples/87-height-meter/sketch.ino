// The higher you are, the less air is above you. So the BMP180 can measure stairs: 8 meters up
// are about 1 hPa less. Press the button to begin at 0 again.
#include <Adafruit_BMP085.h>   // the BMP180 is the newer BMP085, with the same library

const int BUTTON = 18;
Adafruit_BMP085 bmp;           // SDA is 21, SCL is 22. The address is always 0x77
float ground;                  // the air pressure where you begin, in pascal

float pressure() {             // the middle of ten measurements is much quieter than one
  float sum = 0;
  for (int i = 0; i < 10; i++) sum += bmp.readPressure();
  return sum / 10;
}

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  if (!bmp.begin()) {
    Serial.println("No BMP180 found. Check the wires.");
    while (true) delay(1000);
  }
  ground = pressure();
  Serial.printf("Begin at %.1f hPa and %.1f C\n", ground / 100, bmp.readTemperature());
}

void loop() {
  float now = pressure();
  if (digitalRead(BUTTON) == LOW) {
    ground = now;
    Serial.println("This is 0 now.");
  }
  float meters = 44330 * (1 - pow(now / ground, 0.1903));
  Serial.printf("%.1f hPa, height %.0f m\n", now / 100, meters);
  delay(300);
}
