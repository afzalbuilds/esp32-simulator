// The two measuring chips in their other ways: PWM, turned around, two inputs against each other, a limit with an alarm, again and again.
#include <Adafruit_ADS1X15.h>
#include <Adafruit_INA219.h>

Adafruit_INA219 meter(0x41);
Adafruit_ADS1115 ads;
volatile int signs = 0;
void IRAM_ATTR sign() { signs = signs + 1; }

void show(const char *name) {
  delay(60);
  Serial.printf("%s: %.1f mA %.0f mW\n", name, meter.getCurrent_mA(), meter.getPower_mW());
}

void setup() {
  Serial.begin(115200);
  pinMode(26, OUTPUT);
  pinMode(27, INPUT);
  Serial.printf("begin %d %d\n", meter.begin(), ads.begin(0x49));
  show("off");
  digitalWrite(26, HIGH);
  show("on");
  meter.setCalibration_16V_400mA();
  show("fine");
  analogWrite(26, 64);
  show("quarter");
  meter.powerSave(true);
  digitalWrite(26, HIGH);
  show("asleep");
  Serial.printf("one %.3f two %.3f\n", ads.computeVolts(ads.readADC_SingleEnded(0)), ads.computeVolts(ads.readADC_SingleEnded(1)));
  Serial.printf("between %.3f\n", ads.computeVolts(ads.readADC_Differential_0_1()));
  ads.setGain(GAIN_SIXTEEN);
  Serial.printf("too much %d\n", ads.readADC_SingleEnded(0));
  ads.setGain(GAIN_ONE);
  ads.setDataRate(RATE_ADS1115_8SPS);
  long start = millis();
  ads.readADC_SingleEnded(0);
  long took = millis() - start;
  Serial.printf("slow %s\n", took >= 120 && took < 400 ? "yes" : "no");
  ads.setDataRate(RATE_ADS1115_128SPS);
  attachInterrupt(27, sign, RISING);
  ads.startADCReading(ADS1X15_REG_CONFIG_MUX_SINGLE_0, true);
  delay(1000);
  Serial.printf("again and again %s %.3f\n", signs > 4 ? "yes" : "no", ads.computeVolts(ads.getLastConversionResults()));
  detachInterrupt(27);
  ads.startComparator_SingleEnded(0, 16000);        // 16000 is 2 volts
}

void loop() {
  static int before = -1;
  int now = digitalRead(27);
  if (now != before) Serial.println(now ? "quiet" : "alarm");
  before = now;
  if (!now) ads.getLastConversionResults();         // reading switches the alarm off
  delay(100);
}
