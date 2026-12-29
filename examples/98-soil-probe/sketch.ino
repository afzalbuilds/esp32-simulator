// A soil probe on a long cable. It measures water and temperature, and speaks Modbus over the two wires of RS485.
// Drag the two sliders of the probe. When the soil is dry, the blue light of the board goes on.
// Needs the library "ModbusMaster" from Doc Walker.
#include <ModbusMaster.h>

const int DIRECTION = 5;      // to DE and RE of the module: HIGH = talk, LOW = listen
const int LIGHT = 2;          // the blue light on the board
const int ADDRESS = 1;        // the number of the probe. Up to 247 of them can share the two wires
const float DRY = 25;         // percent of water

ModbusMaster probe;

void talk()   { digitalWrite(DIRECTION, HIGH); }
void listen() { digitalWrite(DIRECTION, LOW); }

void setup() {
  Serial.begin(115200);
  pinMode(LIGHT, OUTPUT);
  pinMode(DIRECTION, OUTPUT);
  listen();

  Serial2.begin(9600, SERIAL_8N1, 16, 17);   // GPIO 16 to RO, GPIO 17 to DI
  probe.begin(ADDRESS, Serial2);
  probe.preTransmission(talk);               // only one can talk at a time
  probe.postTransmission(listen);
}

void loop() {
  uint8_t result = probe.readHoldingRegisters(0, 2);   // two numbers, from number 0

  if (result == probe.ku8MBSuccess) {
    float celsius = (int16_t)probe.getResponseBuffer(0) / 100.0;   // int16_t: it can be below zero
    float water = probe.getResponseBuffer(1) / 100.0;
    bool dry = water < DRY;
    digitalWrite(LIGHT, dry);
    Serial.printf("Water: %.1f %%   Soil: %.1f C   %s\n", water, celsius, dry ? "dry" : "good");
  } else if (result == probe.ku8MBResponseTimedOut) {
    Serial.println("No answer. Check the wires A and B, the power, the address and the speed.");
  } else {
    Serial.printf("Something is wrong: code %02X\n", result);
  }
  delay(2000);
}
