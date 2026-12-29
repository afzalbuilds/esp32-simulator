// CAN is the network of cars and machines: many boards on the same two wires, up to 40 m at full speed.
// The driver is part of the ESP32 package. Espressif calls CAN "TWAI".
#include "driver/twai.h"

const gpio_num_t CAN_TX = GPIO_NUM_5, CAN_RX = GPIO_NUM_4;   // to CTX and CRX of the module
const int BUTTON = 18, LAMP = 26;
uint32_t myId;   // every board needs an ID of its own. When two boards talk at once, the lower ID goes first

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LAMP, OUTPUT);
  myId = 0x100 + (uint8_t)(ESP.getEfuseMac() >> 40);   // from the address of this chip

  twai_general_config_t general = TWAI_GENERAL_CONFIG_DEFAULT(CAN_TX, CAN_RX, TWAI_MODE_NORMAL);
  twai_timing_config_t timing = TWAI_TIMING_CONFIG_500KBITS();        // the same on all boards
  twai_filter_config_t filter = TWAI_FILTER_CONFIG_ACCEPT_ALL();
  if (twai_driver_install(&general, &timing, &filter) != ESP_OK || twai_start() != ESP_OK) {
    Serial.println("CAN does not start");
    while (true) delay(1000);
  }
  Serial.printf("CAN is ready, my ID is 0x%03X\n", (unsigned)myId);
}

void loop() {
  static bool before = false;
  bool pressed = digitalRead(BUTTON) == LOW;
  if (pressed != before) {
    before = pressed;
    twai_message_t frame = {};
    frame.identifier = myId;
    frame.data_length_code = 1;       // up to 8 bytes
    frame.data[0] = pressed;
    if (twai_transmit(&frame, pdMS_TO_TICKS(100)) == ESP_OK) Serial.printf("Sent: %d\n", pressed);
  }

  twai_message_t frame;
  if (twai_receive(&frame, pdMS_TO_TICKS(10)) == ESP_OK) {
    digitalWrite(LAMP, frame.data[0]);
    Serial.printf("Board 0x%03X says: %d\n", (unsigned)frame.identifier, frame.data[0]);
  }
}
