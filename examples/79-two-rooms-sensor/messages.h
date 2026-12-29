// What the boards say to each other. This file must be the same in both projects.
#pragma once
#include <Arduino.h>

struct Report {          // from a room to the display
  char room[12];
  float celsius, humidity;
  bool open;             // the window
  uint32_t number;       // counts up. A missing number is a lost message
};

struct Call {            // from the display to a room
  uint8_t beeps;
};
