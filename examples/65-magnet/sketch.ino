// The sensor 49E feels a magnet, and which pole is near. Without a magnet,
// S has half of the supply. A south pole makes it higher, a north pole lower.
// Its data sheet says 1.6 mV for one gauss, with 5 V. With 3.3 V it is less.
const int HALL = 34, LED = 4;
const float MV_PER_GAUSS = 1.6 * 3.3 / 5.0;
int zero = 0;

int measure() {   // the average of 64 measurements jumps less
  long sum = 0;
  for (int i = 0; i < 64; i++) sum += analogReadMilliVolts(HALL);
  return sum / 64;
}

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  zero = measure();   // no magnet near the sensor now, please
  Serial.printf("Without a magnet: %d mV\n", zero);
}

void loop() {
  int gauss = round((measure() - zero) / MV_PER_GAUSS / 10) * 10;   // tens are enough
  if (gauss > 40) Serial.printf("South pole, %d gauss\n", gauss);
  else if (gauss < -40) Serial.printf("North pole, %d gauss\n", -gauss);
  else Serial.println("No magnet");
  analogWrite(LED, constrain(abs(gauss) / 3, 0, 255));
  delay(500);
}
