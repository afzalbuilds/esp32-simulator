// The socket for a tester (OBD-II) is in nearly every car. A question has a number: 0x0D is the speed.
#include "driver/twai.h"

const gpio_num_t CAN_TX = GPIO_NUM_5, CAN_RX = GPIO_NUM_4;   // to CTX and CRX of the module
const int LAMP = 26;
const uint8_t SPEED = 0x0D, RPM = 0x0C, COOLANT = 0x05;

void setup() {
  Serial.begin(115200);
  pinMode(LAMP, OUTPUT);
  twai_general_config_t general = TWAI_GENERAL_CONFIG_DEFAULT(CAN_TX, CAN_RX, TWAI_MODE_NORMAL);
  twai_timing_config_t timing = TWAI_TIMING_CONFIG_500KBITS();        // the speed of most cars
  twai_filter_config_t filter = TWAI_FILTER_CONFIG_ACCEPT_ALL();
  ESP_ERROR_CHECK(twai_driver_install(&general, &timing, &filter));
  ESP_ERROR_CHECK(twai_start());
}

// Asks the car, and gives the two bytes of the answer. -1: no answer
int ask(uint8_t what) {
  twai_message_t question = {};
  question.identifier = 0x7DF;        // to all computers in the car
  question.data_length_code = 8;      // a car wants all 8 bytes
  question.data[0] = 2;               // two bytes count: the next ones
  question.data[1] = 0x01;            // "how is it now?"
  question.data[2] = what;
  twai_transmit(&question, pdMS_TO_TICKS(100));

  twai_message_t answer;
  while (twai_receive(&answer, pdMS_TO_TICKS(200)) == ESP_OK)
    if (answer.identifier == 0x7E8 && answer.data[1] == 0x41 && answer.data[2] == what)
      return answer.data[3] << 8 | answer.data[4];
  return -1;
}

void loop() {
  int speed = ask(SPEED), rpm = ask(RPM), coolant = ask(COOLANT);
  if (speed < 0 || rpm < 0 || coolant < 0) {
    Serial.println("The car does not answer");
  } else {
    rpm /= 4;                                            // the car counts in quarters
    Serial.printf("%d km/h, %d rpm, %d C\n", speed >> 8, rpm, (coolant >> 8) - 40);
    digitalWrite(LAMP, rpm > 5000);
  }
  delay(500);
}
