// Everything that the Cheap Yellow Display has on board: display, touch panel, light sensor, RGB light, memory card and speaker.
#include <SD.h>
#include <SPI.h>
#include <TFT_eSPI.h>

TFT_eSPI tft;                       // on the bus HSPI, see tft_setup.h
SPIClass touchBus(VSPI);
volatile bool wake = true;
void IRAM_ATTR touched() { wake = true; }

int ask(byte command) {             // 12 bits from the chip of the touch panel
  touchBus.transfer(command);
  return touchBus.transfer16(0) >> 3;
}
/** As in the library XPT2046_Touchscreen: without an interrupt there is no measurement. */
bool readTouch(int &x, int &y) {
  if (!wake) return false;
  touchBus.beginTransaction(SPISettings(2000000, MSBFIRST, SPI_MODE0));
  digitalWrite(CYD_TP_CS, LOW);
  int pressure = ask(0xB1) + 4095 - ask(0xC1);
  ask(0x91);
  int along = ask(0x91), across = ask(0xD0);   // the last command switches T_IRQ on again
  digitalWrite(CYD_TP_CS, HIGH);
  touchBus.endTransaction();
  if (pressure < 75) wake = false;
  if (pressure < 300) return false;
  x = map(along, 200, 3700, 0, 319);
  y = map(across, 240, 3800, 0, 239);
  return true;
}

void setup() {
  Serial.begin(115200);
  Serial.printf("At the start: red %d, green %d, blue %d, IO27 %d\n", digitalRead(CYD_LED_RED), digitalRead(CYD_LED_GREEN), digitalRead(CYD_LED_BLUE), (pinMode(27, INPUT), digitalRead(27)));
  tft.init();
  tft.setRotation(1);
  tft.fillScreen(TFT_BLACK);
  tft.fillRect(0, 0, 160, 120, TFT_RED);
  touchBus.begin(CYD_TP_CLK, CYD_TP_MISO, CYD_TP_MOSI, CYD_TP_CS);
  pinMode(CYD_TP_CS, OUTPUT);
  digitalWrite(CYD_TP_CS, HIGH);
  pinMode(CYD_TP_IRQ, INPUT);
  attachInterrupt(digitalPinToInterrupt(CYD_TP_IRQ), touched, FALLING);
  analogSetAttenuation(ADC_0db);
  Serial.printf("Screen %d x %d, light %d. Ready\n", CYD_SCREEN_WIDTH, CYD_SCREEN_HEIGHT, digitalRead(CYD_TFT_BL));
}

void loop() {
  static bool was = false;
  int x, y;
  bool is = readTouch(x, y);
  if (is && !was) { Serial.printf("Touch %d %d\n", x, y); tft.fillCircle(x, y, 6, TFT_YELLOW); }
  if (!is && was) Serial.println("Let go");
  was = is;
  switch (Serial.read()) {
    case 'r': CYD_LED_RED_ON(); break;
    case 'b': CYD_LED_BLUE_ON(); break;
    case 'w': CYD_LED_WHITE_ON(); break;
    case 'o': CYD_LED_RGB_OFF(); break;
    case 'd': CYD_TFT_BL_OFF(); break;
    case 'l': CYD_TFT_BL_ON(); break;
    case 's': tone(CYD_AUDIO_OUT, 440); Serial.println("Sound"); break;
    case 'q': noTone(CYD_AUDIO_OUT); Serial.println("Quiet"); break;
    case 'a': Serial.printf("Light sensor %s\n", analogReadMilliVolts(CYD_LDR) > 110 ? "dark" : "bright"); break;
    case 'c': { touchBus.end(); bool there = SD.begin(CYD_SD_SS); Serial.printf("Card %s, %llu MB\n", there ? "works" : "is not there", SD.cardSize() >> 20); break; }
  }
  delay(10);
}
