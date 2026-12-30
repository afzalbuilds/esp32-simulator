// The board restarts itself a dozen times, while timers, interrupts, pulses and a serial port are busy. Nothing of the old run may be left.
#include <EEPROM.h>
#include <FspTimer.h>
#include <RTC.h>
#include <Servo.h>
#include <WDT.h>
volatile bool begun = false; volatile int early = 0, turns = 0, edges = 0, calls = 0;
// Looks at the chip before the package has started anything: waiting and allowed interrupts, links of interrupts, timers that run, pins that are outputs
struct Look {
  uint32_t waiting = 0, allowed = 0, links = 0, timers = 0, outputs = 0;
  Look() {
    waiting = NVIC->ISPR[0]; allowed = NVIC->ISER[0];
    for (int i = 0; i < 32; i++) if (R_ICU->IELSR[i]) links++;
    R_GPT0_Type* const all[] = { R_GPT0, R_GPT1, R_GPT2, R_GPT3, R_GPT4, R_GPT5, R_GPT6, R_GPT7 };
    for (R_GPT0_Type* g : all) timers += g->GTCR & 1;
    timers += (R_AGT0->AGTCR & 1) + (R_AGT1->AGTCR & 1);
    R_PORT0_Type* const ports[] = { R_PORT0, R_PORT1, R_PORT2, R_PORT3, R_PORT4, R_PORT5 };
    for (R_PORT0_Type* p : ports) outputs += __builtin_popcount(p->PDR);
  }
} look __attribute__((init_priority(101)));
FspTimer timer; Servo servo;
void turn(timer_callback_args_t*) { if (!begun) early++; turns++; }
void edge() { if (!begun) early++; edges++; }
void call() { if (!begun) early++; calls++; }
void setup() {
  int n = EEPROM.read(0); if (n == 255) n = 0; EEPROM.write(0, ++n);
  Serial.begin(115200); Serial1.begin(9600);
  while (!Serial) delay(1);
  Serial.print("start "); Serial.print(n); Serial.print(" left "); Serial.print(look.waiting); Serial.print(" "); Serial.print(look.allowed); Serial.print(" "); Serial.print(look.links); Serial.print(" ");
  Serial.print(look.timers); Serial.print(" "); Serial.println(look.outputs);
  uint8_t type; int8_t channel = FspTimer::get_available_timer(type);
  begun = true;
  timer.begin(TIMER_MODE_PERIODIC, type, channel, 5000.0f, 50.0f, turn); timer.setup_overflow_irq(); timer.open(); timer.start();
  pinMode(3, INPUT_PULLUP); attachInterrupt(digitalPinToInterrupt(3), edge, CHANGE);
  analogWrite(6, 100); servo.attach(9); tone(8, 1000);
  RTC.begin(); RTCTime t(1, Month::JANUARY, 2027, 0, 0, 0, DayOfWeek::FRIDAY, SaveLight::SAVING_TIME_INACTIVE); RTC.setTime(t); RTC.setPeriodicCallback(call, Period::N256_TIMES_EVERY_SEC);
  uint32_t from = millis(); while (millis() - from < 60) {}
  Serial.print("ran "); Serial.print(n); Serial.print(" "); Serial.print(turns); Serial.print(" "); Serial.print(edges); Serial.print(" "); Serial.print(calls); Serial.print(" early "); Serial.println(early); Serial.flush(); delay(5);
  Serial1.print("still sending while it stops");
  if (n <= 12) { if (n & 1) NVIC_SystemReset(); WDT.begin(50); while (true) {} }
  Serial.println("done");
}
void loop() {}
