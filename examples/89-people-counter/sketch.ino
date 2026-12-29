// Two laser sensors in a door: the first one that sees somebody tells the direction.
// Both sensors have the address 0x29. So one of them must sleep while the other one gets a new address.
#include <Adafruit_VL53L0X.h>

const int SLEEP_A = 18, SLEEP_B = 19;    // XSHUT: LOW switches a sensor off
Adafruit_VL53L0X a, b;
int people = 0;

void setup() {
  Serial.begin(115200);
  pinMode(SLEEP_A, OUTPUT);
  pinMode(SLEEP_B, OUTPUT);
  digitalWrite(SLEEP_A, LOW);            // both sleep
  digitalWrite(SLEEP_B, LOW);
  delay(10);
  digitalWrite(SLEEP_A, HIGH);           // only the first one wakes up
  delay(10);
  if (!a.begin(0x30)) Serial.println("Sensor A does not answer.");
  digitalWrite(SLEEP_B, HIGH);           // now the second one
  delay(10);
  if (!b.begin(0x31)) Serial.println("Sensor B does not answer.");
  Serial.println("The door is ready.");
}

bool somebody(Adafruit_VL53L0X &sensor) {
  VL53L0X_RangingMeasurementData_t result;
  sensor.rangingTest(&result);
  return result.RangeStatus != 4 && result.RangeMilliMeter < 700;   // the door is 800 mm wide
}

void loop() {
  static char first = 0, last = 0;
  bool seesA = somebody(a), seesB = somebody(b);
  if (seesA != seesB) {                  // only one of them sees somebody
    last = seesA ? 'A' : 'B';
    if (!first) first = last;
  }
  if (!seesA && !seesB && first) {       // the door is free again
    if (first != last) {
      people += first == 'A' ? 1 : -1;
      Serial.printf("Somebody goes %s. Inside: %d\n", first == 'A' ? "in" : "out", people);
    } else {
      Serial.println("Somebody turned around.");
    }
    first = 0;
  }
}
