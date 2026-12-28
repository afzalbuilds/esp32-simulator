// A door sensor has two parts: a magnet on the door, and a switch in the frame.
// The magnet closes the switch. With INPUT_PULLUP: door closed = LOW, open = HIGH.
// A broken wire is HIGH, too. It looks like an open door: right for an alarm.
const int DOOR = 27, BUZZER = 19;
const unsigned long TOO_LONG = 5000;   // milliseconds

bool wasOpen = false;
unsigned long openSince = 0;

void setup() {
  Serial.begin(115200);
  pinMode(DOOR, INPUT_PULLUP);
  pinMode(BUZZER, OUTPUT);
  Serial.println("Open the door");
}

void loop() {
  bool isOpen = digitalRead(DOOR) == HIGH;
  if (isOpen != wasOpen) {
    wasOpen = isOpen;
    openSince = millis();
    Serial.println(isOpen ? "The door is open" : "The door is closed");
    delay(20);   // a real switch jumps for some milliseconds
  }
  bool tooLong = isOpen && millis() - openSince > TOO_LONG;
  digitalWrite(BUZZER, tooLong && (millis() / 250) % 2 == 0);
}
