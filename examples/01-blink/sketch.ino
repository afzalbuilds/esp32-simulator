// The first sketch: a light goes on and off.
const int LED = 2;            // also the blue light on the board

void setup() {                // runs once at the start
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  Serial.println("Hello from the ESP32");
}

void loop() {                 // runs again and again
  digitalWrite(LED, HIGH);
  Serial.println("LED is ON");
  delay(1000);
  digitalWrite(LED, LOW);
  Serial.println("LED is OFF");
  delay(1000);
}
