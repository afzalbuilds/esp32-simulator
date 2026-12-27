// Each RFID card has its own number. The reader RC522 reads it without touching the card.
#include <MFRC522.h>
#include <SPI.h>

const int RED = 4, GREEN = 2;
const String MY_CARD = "DE AD BE EF";   // the number of your card: this sketch prints it

MFRC522 reader(5, 22);   // SDA, RST

void setup() {
  Serial.begin(115200);
  pinMode(RED, OUTPUT);
  pinMode(GREEN, OUTPUT);
  SPI.begin();
  reader.PCD_Init();
  if (!reader.PCD_PerformSelfTest()) Serial.println("The reader does not answer. Check the wires.");
  reader.PCD_Init();   // the self test switches the reader off
  digitalWrite(RED, HIGH);
  Serial.println("Hold a card to the reader");
}

void loop() {
  if (!reader.PICC_IsNewCardPresent() || !reader.PICC_ReadCardSerial()) return;

  String number;
  for (byte i = 0; i < reader.uid.size; i++) {
    char two[4];
    snprintf(two, sizeof(two), i ? " %02X" : "%02X", reader.uid.uidByte[i]);
    number += two;
  }
  reader.PICC_HaltA();   // this card is done, until somebody takes it away and brings it again

  if (number == MY_CARD) {
    Serial.println("Welcome! " + number);
    digitalWrite(RED, LOW);
    digitalWrite(GREEN, HIGH);
    delay(1500);
    digitalWrite(GREEN, LOW);
    digitalWrite(RED, HIGH);
  } else {
    Serial.println("Unknown card " + number);
  }
}
