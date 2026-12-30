// How exact the time inside of the chip is, and a timer of the package
#include <FspTimer.h>
FspTimer timer; volatile int turns = 0;
void turn(timer_callback_args_t*) { turns++; }
void setup() {
  Serial.begin(115200); pinMode(5, INPUT);
  while (!Serial) delay(1);
  uint8_t type; int8_t channel = FspTimer::get_available_timer(type); if (channel < 0) channel = FspTimer::get_available_timer(type, true);
  timer.begin(TIMER_MODE_PERIODIC, type, channel, 1000.0f, 50.0f, turn); timer.setup_overflow_irq(); timer.open(); timer.start();
  Serial.println("ready");
}
void loop() {
  if (Serial.read() == 't') { int from = turns; uint32_t a = micros(); delay(500); uint32_t b = micros(); int n = turns - from; Serial.print("turns "); Serial.print(n); Serial.print(" in "); Serial.println(b - a); }
}
