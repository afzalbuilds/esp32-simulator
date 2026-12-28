// What the ESP32 package really does with the attenuation of an analog pin. The slider gives about 0.5 V.
#if ARDUINO_XIAO_ESP32C3
const int PIN = D1;
#else
const int PIN = 34;
#endif

void look(const char *when) {
  int number = 0, volts = 0;
  for (int i = 0; i < 16; i++) {
    number += analogRead(PIN);
    volts += analogReadMilliVolts(PIN);
  }
  number /= 16;
  volts /= 16;
  Serial.printf("%s: a %s number, a %s voltage\n", when, number > 1200 ? "big" : "small", volts > 420 && volts < 580 ? "right" : "wrong");
}

void setup() {
  Serial.begin(115200);
  analogSetPinAttenuation(PIN, ADC_0db);
  look("Too early");
  analogSetPinAttenuation(PIN, ADC_0db);
  look("One pin");
  pinMode(PIN, INPUT);
  look("After pinMode");
  analogSetAttenuation(ADC_0db);
  look("All pins");
  analogSetAttenuation(ADC_11db);
  look("As before");
}

void loop() {}
