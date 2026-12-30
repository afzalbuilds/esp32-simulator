// Sketches for the simple sensors of kits, as they are in many lessons on the internet.
const int VIBRATION = 27, FLAME = 26, OBSTACLE = 25, HALL = 34;

void setup() {
  Serial.begin(115200);
  pinMode(VIBRATION, INPUT);
  pinMode(FLAME, INPUT);
  pinMode(OBSTACLE, INPUT);
  Serial.println("Send p, w or a");
}

void loop() {
  if (!Serial.available()) return;
  switch (Serial.read()) {
    case 'p': {   // the length of seven HIGH pulses in a row. The pauses between them are at least 4 ms
      long all[7];
      Serial.println("pulseIn");
      // A busy computer can stop the sketch for some milliseconds, and then a pulse is lost. All seven come within 73 ms. If it took longer, wait for the rest, and measure again.
      for (bool good = false; !good;) {
        unsigned long first = 0;
        for (long &t : all) { t = pulseIn(VIBRATION, HIGH, 5000000); if (!first) first = millis(); }
        good = millis() - first < 80;
        if (!good) for (unsigned long rest = millis(); millis() - rest < 12;) if (digitalRead(VIBRATION)) rest = millis();
      }
      Serial.print("HIGH for");
      for (long t : all) Serial.printf(" %.1f", t / 1000.0);
      Serial.println(" ms");
      break;
    }
    case 'w': {   // how long is the line LOW? Between two pulses, and at rest
      Serial.printf("rest %ld\n", pulseIn(VIBRATION, HIGH, 200000));
      break;
    }
    case 'a':
      Serial.printf("flame %d, obstacle %d, hall %d\n", digitalRead(FLAME), digitalRead(OBSTACLE), analogReadMilliVolts(HALL) / 100);
      break;
  }
}
