// A voice recorder without any wires. The XIAO ESP32S3 Sense has a microphone and a slot
// for a memory card on the board. Press the button B: the board listens for 3 seconds and
// writes the sound onto the card. Every computer can play such a WAV file.
#include <ESP_I2S.h>
#include <SD.h>

const int MIC_CLOCK = 42, MIC_DATA = 41, BUTTON = 0, CARD = 21;
const int RATE = 16000;   // so many numbers in one second
I2SClass mic;
int number = 0;

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  // This microphone sends single bits (PDM). The chip makes numbers out of them.
  mic.setPinsPdmRx(MIC_CLOCK, MIC_DATA);
  if (!mic.begin(I2S_MODE_PDM_RX, RATE, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO)) {
    Serial.println("The microphone does not work");
    while (true) delay(1000);
  }
  if (!SD.begin(CARD)) {
    Serial.println("No card in the slot");
    while (true) delay(1000);
  }
  Serial.println("Press the button B on the board");
}

void loop() {
  if (digitalRead(BUTTON) == LOW) {
    Serial.println("I listen for 3 seconds ...");
    size_t size;
    uint8_t *wav = mic.recordWAV(3, &size);   // it gets 96 kB of memory for the sound
    if (wav == NULL) {
      Serial.println("Not enough memory");
      return;
    }
    String name = "/record" + String(++number) + ".wav";
    File file = SD.open(name, FILE_WRITE);
    file.write(wav, size);
    file.close();
    free(wav);                                // the memory is free again
    Serial.printf("%s has %u bytes\n", name.c_str(), size);
  }
  delay(10);
}
