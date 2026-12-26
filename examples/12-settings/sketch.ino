// Preferences keep a number in the flash memory.
// It is still there after a restart.
#include <Preferences.h>

const int BUTTON = 18;
Preferences settings;
int counter = 0;
bool lastButton = HIGH;

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);

  settings.begin("demo", false);
  counter = settings.getInt("counter", 0);
  Serial.printf("Saved number: %d\n", counter);
  int reason = esp_reset_reason();
  Serial.printf("Reason of this start: %d\n", reason);
}

void loop() {
  bool button = digitalRead(BUTTON);
  if (button == LOW && lastButton == HIGH) {
    counter++;
    settings.putInt("counter", counter);
    Serial.printf("New number: %d\n", counter);
    if (counter % 3 == 0) {
      Serial.println("Restart");
      delay(100);
      ESP.restart();
    }
  }
  lastButton = button;
  delay(20);
}
