// The XIAO ESP32S3 has a fast chip with two cores, nine touch pins (D0 to D5 and D8 to D10) and a small orange light.
// Two things are the other way around here: LOW switches the light on, and touchRead() gives a BIGGER number for a finger.
const int PAD = D0;
const int LEVELS[4] = {0, 30, 110, 255};

uint32_t limit = 0;
int level = 0;
bool touchedBefore = false;

void showLevel() {
  analogWrite(LED_BUILTIN, 255 - LEVELS[level]);   // 255 is always HIGH: the light is off
  Serial.printf("Brightness %d\n", LEVELS[level]);
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  showLevel();
  delay(100);
  uint32_t nobody = touchRead(PAD);
  limit = nobody + nobody / 5;   // boards and wires are different, so the sketch looks first
  Serial.printf("Without a finger: %u\n", (unsigned)nobody);
}

void loop() {
  bool touched = touchRead(PAD) > limit;
  if (touched && !touchedBefore) {
    level = (level + 1) % 4;
    showLevel();
  }
  touchedBefore = touched;
  delay(30);
}
