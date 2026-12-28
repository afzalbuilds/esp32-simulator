#pragma once
#include "WString.h"
#include "esp_system.h"
#include "esp_partition.h"
#include "esp_arduino_version.h"

typedef enum { FM_QIO, FM_QOUT, FM_DIO, FM_DOUT, FM_FAST_READ, FM_SLOW_READ, FM_UNKNOWN = 0xff } FlashMode_t;

class EspClass {
 public:
  void restart() { esp_restart(); }
  // These answers are the ones of a real ESP32 DevKit V1 (compared in test/board).
  const char *getChipModel() { return "ESP32-D0WD-V3"; }
  uint8_t getChipCores() { return 2; }
  uint32_t getCpuFreqMHz() { return 240; }
  uint32_t getCycleCount();
  uint32_t getFlashChipSize() { return 4 * 1024 * 1024; }
  uint32_t getFlashChipSpeed() { return 80000000; }
  uint32_t getFlashFrequencyMHz() { return 80; }
  FlashMode_t getFlashChipMode() { return FM_DIO; }
  uint16_t getChipRevision() { return 301; }   // 3.1
  const char *getSdkVersion() { return esp_get_idf_version(); }
  const char *getCoreVersion() { return ESP_ARDUINO_VERSION_STR; }
  void deepSleep(uint64_t us);
  // It begins with the numbers of a small sketch on the board. After that, the memory counts that the sketch really takes and gives back. See chip.cpp.
  uint32_t getHeapSize() { return 377700; }
  uint32_t getFreeHeap();
  uint32_t getMinFreeHeap();
  uint32_t getMaxAllocHeap();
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
