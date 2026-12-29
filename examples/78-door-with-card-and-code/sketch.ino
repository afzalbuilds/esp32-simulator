// A door for a workshop: it opens with a card or with a code, learns new cards, and writes
// down who came. The tab "Guide" explains it.
#include <ESP32Servo.h>
#include <Keypad.h>
#include <LiquidCrystal_PCF8574.h>
#include <LittleFS.h>
#include <MFRC522.h>
#include <Preferences.h>
#include <RTClib.h>
#include <SPI.h>

const String CODE = "1234";                // change it before you use a real door
const int SERVO = 21, BUZZER = 47;
const int SDA_PIN = 1, SCL_PIN = 2;        // the ESP32-S3 can use nearly every pin for I2C and SPI
const int CS_PIN = 42, SCK_PIN = 41, MOSI_PIN = 40, MISO_PIN = 39, RST_PIN = 38;
const unsigned long OPEN_TIME = 3000;      // milliseconds
const unsigned long LOCK_TIME = 10000;     // after three mistakes. A real door needs more: 60000

char keys[4][4] = {{'1', '2', '3', 'A'}, {'4', '5', '6', 'B'}, {'7', '8', '9', 'C'}, {'*', '0', '#', 'D'}};
byte rowPins[4] = {18, 17, 16, 15};
byte columnPins[4] = {7, 6, 5, 4};
Keypad keypad(makeKeymap(keys), rowPins, columnPins, 4, 4);
LiquidCrystal_PCF8574 lcd(0x27);
MFRC522 reader(CS_PIN, RST_PIN);
RTC_DS3231 rtc;
Preferences memory;                        // stays when the power is off
Servo bolt;

enum State { WAITING, WELCOME, BLOCKED, LEARN };   // OPEN and CLOSED belong to the library Keypad
State state;
unsigned long since;                       // when this state began
String typed;
int mistakes = 0;

// ---------- small helpers ----------
void show(String first, String second) {
  lcd.setCursor(0, 0);
  lcd.printf("%-16s", first.c_str());      // spaces delete the old text
  lcd.setCursor(0, 1);
  lcd.printf("%-16s", second.c_str());
}

void beep(int times, int length) {
  for (int i = 0; i < times; i++) {
    digitalWrite(BUZZER, HIGH);
    delay(length);
    digitalWrite(BUZZER, LOW);
    delay(80);
  }
}

/** Writes one line with the time into a file, and to the Serial Monitor. */
void note(String text) {
  char when[] = "YYYY-MM-DD hh:mm:ss";
  rtc.now().toString(when);
  String line = String(when) + "  " + text;
  Serial.println(line);
  File file = LittleFS.open("/log.txt", FILE_APPEND);
  file.println(line);
  file.close();
}

void go(State next) {
  state = next;
  since = millis();
  typed = "";
  bolt.write(next == WELCOME ? 90 : 0);
  if (next == WAITING) show("Card or code", "");
  if (next == WELCOME) show("Welcome!", "The door is open");
  if (next == BLOCKED) show("Locked", "Please wait");
  if (next == LEARN) show("New card", "Hold it here");
}

void letIn(String who) {
  mistakes = 0;
  note("open: " + who);
  go(WELCOME);
  beep(1, 150);
}

void refuse(String who) {
  mistakes++;
  note("refused: " + who);
  show("No", String(3 - mistakes) + " more tries");
  beep(2, 60);
  typed = "";
  if (mistakes >= 3) {
    mistakes = 0;
    note("locked");
    go(BLOCKED);
  }
}

// ---------- the card reader ----------
/** The number of a new card, or an empty text. */
String readCard() {
  if (!reader.PICC_IsNewCardPresent() || !reader.PICC_ReadCardSerial()) return "";
  String number;
  for (byte i = 0; i < reader.uid.size; i++) {
    char two[3];
    snprintf(two, sizeof(two), "%02X", reader.uid.uidByte[i]);
    number += two;
  }
  reader.PICC_HaltA();
  return number;
}

void useCard(String number) {
  String known = memory.getString("cards");       // all numbers, with a space after each one
  bool isKnown = known.indexOf(number + " ") >= 0;
  if (state == LEARN) {
    if (!isKnown) memory.putString("cards", known + number + " ");
    note("new card " + number);
    beep(3, 60);
    go(WAITING);
  } else if (isKnown) {
    letIn("card " + number);
  } else {
    refuse("card " + number);
  }
}

// ---------- the keypad ----------
void useKey(char key) {
  if (key >= '0' && key <= '9') {
    if (typed.length() < 8) typed += key;
    String stars;
    for (unsigned i = 0; i < typed.length(); i++) stars += '*';
    show("Code, then #", stars);
    return;
  }
  bool right = typed == CODE;
  if (key == '*') go(WAITING);                     // begin again
  else if (key == '#' && right) letIn("code");
  else if (key == 'A' && right) go(LEARN);
  else if (key == 'B' && right) {
    memory.remove("cards");
    note("all cards deleted");
    go(WAITING);
  } else if (typed.length()) refuse("wrong code");
}

// ---------- everything together ----------
void setup() {
  Serial.begin(115200);
  pinMode(BUZZER, OUTPUT);
  bolt.attach(SERVO);
  Wire.begin(SDA_PIN, SCL_PIN);
  lcd.begin(16, 2);
  lcd.setBacklight(255);
  if (!rtc.begin()) Serial.println("The clock does not answer. Check its wires.");
  if (!LittleFS.begin(true)) Serial.println("No room for the log file");   // true: format it at first
  memory.begin("door");
  SPI.begin(SCK_PIN, MISO_PIN, MOSI_PIN);
  reader.PCD_Init();
  go(WAITING);
  Serial.println("The door is ready. Type log to see who came.");
}

void loop() {
  unsigned long time = millis() - since;
  if (state == WELCOME && time > OPEN_TIME) go(WAITING);
  if (state == BLOCKED && time > LOCK_TIME) go(WAITING);
  if (state == LEARN && time > 10000) go(WAITING);  // nobody came with a card

  char key = keypad.getKey();
  String card = readCard();
  if (state != BLOCKED && state != WELCOME) {
    if (key && state == WAITING) useKey(key);
    if (card.length()) useCard(card);
  }

  if (Serial.available() && Serial.readStringUntil('\n').startsWith("log")) {
    File file = LittleFS.open("/log.txt");
    while (file && file.available()) Serial.write(file.read());
    Serial.println("--- end of the log ---");
  }
  delay(10);
}
