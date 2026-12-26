// Dry soil starts the pump. A safety time always stops it.
const int SOIL = 34;
const int PUMP = 5;
const int DRY = 2900;         // measured in dry air
const int WET = 1700;         // measured in water
const unsigned long LONGEST = 5000;   // 5 seconds

bool pumpOn = false;
unsigned long startedAt = 0, lastReport = 0;

void setup() {
  Serial.begin(115200);
  pinMode(PUMP, OUTPUT);
  digitalWrite(PUMP, LOW);    // off at the start
}

void setPump(bool on, const char *why) {
  pumpOn = on;
  startedAt = millis();
  digitalWrite(PUMP, on);
  Serial.printf("Pump %s: %s\n", on ? "ON" : "OFF", why);
}

void loop() {
  int moisture = map(analogRead(SOIL), DRY, WET, 0, 100);
  moisture = constrain(moisture, 0, 100);
  bool waited = startedAt == 0 || millis() - startedAt > 3000;

  if (!pumpOn && moisture < 30 && waited) {
    setPump(true, "soil is dry");
  }
  if (pumpOn && moisture > 60) {
    setPump(false, "soil is wet");
  }
  if (pumpOn && millis() - startedAt > LONGEST) {
    setPump(false, "safety time");
  }

  if (millis() - lastReport > 1000) {
    lastReport = millis();
    Serial.printf("Moisture %d %%\n", moisture);
  }
}
