// An alarm for a box. One sensor feels a touch, the other one feels a fall.
// A touch gives very short HIGH pulses. loop() would miss them,
// so an interrupt counts them.
const int SHAKE = 27, TILT = 26, LED = 19;

volatile int pulses = 0;   // volatile: an interrupt changes it
int before = 0;
bool wasDown = false;

void IRAM_ATTR onPulse() { pulses = pulses + 1; }

void setup() {
  Serial.begin(115200);
  pinMode(SHAKE, INPUT);
  pinMode(TILT, INPUT_PULLUP);   // LOW = upright, HIGH = it fell over
  pinMode(LED, OUTPUT);
  attachInterrupt(digitalPinToInterrupt(SHAKE), onPulse, RISING);
  Serial.println("Do not touch the box");
}

void loop() {
  delay(500);
  int all = pulses, news = all - before;
  before = all;
  bool touched = news >= 3;      // one or two can come from a car outside
  if (touched) Serial.printf("Somebody touches the box: %d pulses\n", news);

  bool isDown = digitalRead(TILT) == HIGH;
  if (isDown != wasDown) Serial.println(isDown ? "The box fell over" : "The box stands again");
  wasDown = isDown;

  digitalWrite(LED, touched || isDown);
}
