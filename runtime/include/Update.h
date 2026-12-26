// Updates over Wi-Fi are not simulated. begin() says no, as on a board without space for a second program.
#pragma once
#include <stddef.h>
#include <stdint.h>
#define UPDATE_SIZE_UNKNOWN 0xFFFFFFFF
#define U_FLASH 0
#define UPDATE_ERROR_NO_PARTITION 10
class UpdateClass {
public:
  bool begin(size_t = UPDATE_SIZE_UNKNOWN, int = U_FLASH) { return false; }
  size_t write(uint8_t *, size_t) { return 0; }
  bool end(bool = false) { return false; }
  void abort() {}
  bool isRunning() { return false; }
  bool isFinished() { return false; }
  bool hasError() { return true; }
  uint8_t getError() { return UPDATE_ERROR_NO_PARTITION; }
  const char *errorString() { return "Updates over Wi-Fi are not simulated"; }
};
inline UpdateClass Update;
