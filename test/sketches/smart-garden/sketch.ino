// A garden that waters itself: an RS485 soil probe, a relay with a pump, and Arduino Cloud.
// It goes on without internet, and it stops when the probe is silent or when water does not help.
#include "thingProperties.h"
#include <ModbusMaster.h>
#include <Preferences.h>
#include <Ticker.h>

const int RX_PIN = 16;      // to RO
const int TX_PIN = 17;      // to DI
const int DIR_PIN = 5;      // to DE and RE
const int RELAY_PIN = 18;
const int LED_PIN = 2;
const int ADDRESS = 1;     // or 17

const float TOO_DRY = 20;  // percent
const float FROST = 3;     // degrees

const unsigned long PORTION = 5000;  // 5 s
// 10 s for the desk, 600000 for a plant
const unsigned long REST = 10000;
const unsigned long MEASURE = 5000;

enum State {
  WAITING, WATERING, RESTING, FAULT
};
const char *NAMES[] = {
  "waiting", "watering", "resting", "FAULT"
};

State state = RESTING;       // rest first
unsigned long since = 0;     // its beginning
unsigned long measured = 0;  // last question

int misses = 0;        // no answer, how often
int useless = 0;       // portions, no effect
float before = 0;      // before a portion
bool planned = false;  // schedule says "now"

ModbusMaster probe;
Ticker safety;       // the emergency stop
Preferences memory;  // survives a power cut

void talk()   { digitalWrite(DIR_PIN, HIGH); }
void listen() { digitalWrite(DIR_PIN, LOW); }

void setup() {
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);  // pump off
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  delay(1500);

  pinMode(DIR_PIN, OUTPUT);
  listen();
  Serial2.begin(9600, SERIAL_8N1, RX_PIN, TX_PIN);
  probe.begin(ADDRESS, Serial2);
  probe.preTransmission(talk);
  probe.postTransmission(listen);
  measure();

  memory.begin("garden");
  auto_mode = memory.getBool("auto", true);

  initProperties();
  // after an outage, the board knows best
  ArduinoCloud
    .addProperty(pump, Permission::ReadWrite)
    .onSync(DEVICE_WINS);
  ArduinoCloud.begin(ArduinoIoTPreferredConnection);
  setDebugMessageLevel(2);
  ArduinoCloud.printDebugInfo();
}

void loop() {
  ArduinoCloud.update();

  if (millis() - measured >= MEASURE) {
    measured = millis();
    measure();
    planned = watering.isActive();
  }

  decide();

  // a fault: the blue light blinks
  bool blink = (millis() / 250) % 2 == 0;
  bool light = state == FAULT && blink;
  digitalWrite(LED_PIN, light);
}

void measure() {
  uint8_t result =
    probe.readHoldingRegisters(0, 2);
  if (result != probe.ku8MBSuccess) {
    misses++;
    // keep the last good values
    return;
  }
  misses = 0;
  // int16_t, because it can be below zero
  int16_t raw = probe.getResponseBuffer(0);
  soil_temperature = raw / 100.0;
  uint16_t wet = probe.getResponseBuffer(1);
  soil_moisture = wet / 100.0;
}

// The only place where the state changes
void go(State next) {
  state = next;
  since = millis();

  pump = (state == WATERING);
  digitalWrite(RELAY_PIN, pump);
  if (pump) safety.once_ms(PORTION, relayOff);

  if (state == FAULT) {
    // the dashboard shows it
    auto_mode = false;
    memory.putBool("auto", false);
  }
  Serial.println(NAMES[state]);
}

// The Ticker calls this, even when
// loop() has to wait
void relayOff() {
  digitalWrite(RELAY_PIN, LOW);
}

void decide() {
  unsigned long time = millis() - since;

  switch (state) {
    case WAITING:
      if (misses >= 3) {
        go(FAULT);  // the probe is silent
      } else if (needsWater()) {
        before = soil_moisture;
        go(WATERING);
      }
      break;

    case WATERING:
      if (time >= PORTION || !pump) {
        go(RESTING);
      }
      break;

    case RESTING:
      pump = false;  // the switch jumps back
      if (time >= REST) checkResult();
      break;

    case FAULT:
      pump = false;
      break;
  }
}

bool needsWater() {
  if (pump) return true;         // the switch
  if (misses > 0) return false;  // no answer
  if (soil_temperature < FROST) return false;
  if (planned) return true;      // schedule
  return auto_mode && soil_moisture < TOO_DRY;
}

// Three portions, still dry: tank empty?
void checkResult() {
  bool dry = soil_moisture < TOO_DRY;
  bool helped = soil_moisture >= before + 1;

  if (dry && !helped) useless++;
  else useless = 0;

  if (useless >= 3) go(FAULT);
  else go(WAITING);
}

// Repaired? Switch the auto mode on again
void onAutoModeChange() {
  memory.putBool("auto", auto_mode);
  if (state == FAULT && auto_mode) {
    useless = 0;
    before = 0;
    go(RESTING);
  }
}

// decide() looks at these two all the time
void onPumpChange() {}
void onWateringChange() {}
