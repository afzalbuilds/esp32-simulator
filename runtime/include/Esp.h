#pragma once
#include "WString.h"
#include "esp_system.h"
#include "esp_partition.h"

class EspClass {
 public:
  void restart() { esp_restart(); }
  const char *getChipModel() { return "ESP32 (simulated)"; }
  uint8_t getChipCores() { return 2; }
  uint32_t getCpuFreqMHz() { return 240; }
  uint32_t getFlashChipSize() { return 4 * 1024 * 1024; }
  uint8_t getChipRevision() { return 3; }
  const char *getSdkVersion() { return "simulator"; }
  // Invented, but typical numbers. The memory of the computer is much bigger, so nothing is measured here.
  uint32_t getHeapSize() { return 320000; }
  uint32_t getFreeHeap() { return 240000; }
  uint32_t getMinFreeHeap() { return 230000; }
  uint32_t getMaxAllocHeap() { return 110000; }
  uint32_t getSketchSize() { return 1000000; }
  uint32_t getFreeSketchSpace() { return 1310720; }
  bool flashRead(uint32_t, uint32_t *, size_t) { return false; }   // there is no flash memory with a program in it
  uint64_t getEfuseMac();
};
extern EspClass ESP;
