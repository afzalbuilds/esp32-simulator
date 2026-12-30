// An interrupt: the chip stops its work for a moment and runs the function pressed(). So the board
// notices the button also while loop() waits in delay().
// On the Uno R3 and the Nano, only pin 2 and pin 3 can do this with attachInterrupt().

const int BUTTON = 2;

volatile unsigned int count = 0;       // volatile: the variable changes in the interrupt
volatile unsigned long lastTime = 0;

void pressed() {
  unsigned long now = millis();
  if (now - lastTime > 50) count++;    // a real button bounces: it switches a few times in some milliseconds
  lastTime = now;
}

void setup() {
  Serial.begin(9600);
  pinMode(BUTTON, INPUT_PULLUP);       // the button connects the pin to GND, so pressed is LOW
  attachInterrupt(digitalPinToInterrupt(BUTTON), pressed, FALLING);
  Serial.println(F("Press the button"));
}

void loop() {
  noInterrupts();                      // an int has two bytes here. The interrupt must not change it between them
  unsigned int now = count;
  interrupts();

  Serial.print(F("Counted "));
  Serial.println(now);
  delay(2000);                         // the interrupt works in the meantime
}
