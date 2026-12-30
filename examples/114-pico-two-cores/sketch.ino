// The chip of the Pico has two cores. They work at the same time.
// setup() and loop() run on the first core. setup1() and loop1() run on the second core.
// So the light blinks without a stop, also while the first core waits.

const int LED = 15;

volatile unsigned long blinks = 0;   // volatile: the second core changes it, the first core reads it

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  Serial.println("The first core starts");
}

void loop() {
  Serial.println("First core: slow work starts");
  delay(3000);                       // this stands for a slow job
  Serial.print("First core: done. The second core blinked ");
  Serial.print(blinks);
  Serial.println(" times");
}

void setup1() {
  pinMode(LED, OUTPUT);
}

void loop1() {
  digitalWrite(LED, HIGH);
  delay(250);
  digitalWrite(LED, LOW);
  delay(250);
  blinks = blinks + 1;
}
