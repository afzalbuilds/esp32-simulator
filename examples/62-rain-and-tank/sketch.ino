// Two sensors with open copper lines: one for rain, one for the water in a tank.
// Current and water together eat the copper away. So each sensor gets its power
// from a pin, and only while the sketch measures.
// Millivolts (mV) mean the same on every ESP32. The numbers of analogRead() do not.
const int RAIN_POWER = 25, RAIN = 34;   // more rain: less voltage
const int TANK_POWER = 26, TANK = 35;   // more water: more voltage

int measure(int power, int pin) {
  digitalWrite(power, HIGH);
  delay(100);   // the sensor wakes up
  int mv = analogReadMilliVolts(pin);
  digitalWrite(power, LOW);
  return mv;
}

void setup() {
  Serial.begin(115200);
  pinMode(RAIN_POWER, OUTPUT);
  pinMode(TANK_POWER, OUTPUT);
}

void loop() {
  int rain = measure(RAIN_POWER, RAIN), tank = measure(TANK_POWER, TANK);
  // Every sensor is a little different. Try yours, and change these numbers.
  const char *weather = rain < 1600 ? "strong rain" : rain < 2700 ? "some rain" : "dry";
  const char *water = tank > 1200 ? "full" : tank > 250 ? "some water" : "empty";
  Serial.printf("Rain %d mV: %s. Tank %d mV: %s.\n", rain, weather, tank, water);
  delay(1800);
}
