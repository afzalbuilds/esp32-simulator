// A thermocouple measures up to 1000 degrees. The sketch keeps an oven at 180 degrees.
// The light stands for the heater. When the probe is off, the heater must be off, too.
#include <max6675.h>

const int CLOCK = 18, SELECT = 5, DATA = 19, HEATER = 26;
const float WANTED = 180;
MAX6675 probe(CLOCK, SELECT, DATA);

void setup() {
  Serial.begin(115200);
  pinMode(HEATER, OUTPUT);
  delay(500);                    // the first measurement needs a moment
}

void loop() {
  static bool heating = false;
  float celsius = probe.readCelsius();
  if (isnan(celsius)) {          // no probe: nobody knows how hot it is
    heating = false;
    Serial.println("The probe is off. The heater is off.");
  } else {
    if (celsius < WANTED - 5) heating = true;    // 10 degrees between on and off:
    if (celsius > WANTED + 5) heating = false;   // so it does not switch all the time
    Serial.printf("%.2f C, heater %s\n", celsius, heating ? "on" : "off");
  }
  digitalWrite(HEATER, heating);
  delay(500);                    // the chip needs 0.22 seconds for one measurement
}
