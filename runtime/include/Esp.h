#pragma once
#include "WString.h"
#include "esp_system.h"
#include "esp_partition.h"

typedef enum { FM_QIO, FM_QOUT, FM_DIO, FM_DOUT, FM_FAST_READ, FM_SLOW_READ, FM_UNKNOWN = 0xff } FlashMode_t;

class EspClass {
 public:
  void restart() { esp_restart(); }
  const char *getChipModel() { return "ESP32 (simulated)"; }
  uint8_t getChipCores() { return 2; }
  uint32_t getCpuFreqMHz() { return 240; }
  uint32_t getCycleCount();
  uint32_t getFlashChipSize() { return 4 * 1024 * 1024; }
  uint32_t getFlashChipSpeed() { return 80000000; }
  uint32_t getFlashFrequencyMHz() { return 80; }
  FlashMode_t getFlashChipMode() { return FM_QIO; }
  uint8_t getChipRevision() { return 3; }
  const char *getSdkVersion() { return "simulator"; }
  const char *getCoreVersion() { return "3.3.0"; }
  void deepSleep(uint64_t us);
  // Invented, but typical numbers. The memory of the computer is much bigger, so nothing is measured here.
  uint32_t getHeapSize() { return 320000; }
  uint32_t getFreeHeap() { return 240000; }
  uint32_t getMinFreeHeap() { return 230000; }
  uint32_t getMaxAllocHeap() { return 110000; }
  uint32_t getPsramSize() { return 0; }   // this board has none
  uint32_t getFreePsram() { return 0; }
  uint32_t getMinFreePsram() { return 0; }
  uint32_t getMaxAllocPsram() { return 0; }
  uint32_t getSketchSize() { return 1000000; }
  String getSketchMD5() { return "00000000000000000000000000000000"; }
  uint32_t getFreeSketchSpace() { return 1310720; }
  bool flashRead(uint32_t, uint32_t *, size_t) { return false; }   // there is no flash memory with a program in it
  uint64_t getEfuseMac();
};
extern EspClass ESP;
