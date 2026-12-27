// Memory card. The simulator checks the wires and the power, and then uses a folder of this computer.
#pragma once
#include "FS.h"
#include "SPI.h"
#include "sd_defines.h"

namespace fs {
class SDFS : public FS {
 public:
  SDFS();
  bool begin(uint8_t ssPin = SS, SPIClass &spi = SPI, uint32_t frequency = 4000000, const char *mountpoint = "/sd", uint8_t maxFiles = 5, bool formatIfEmpty = false);
  void end();
  sdcard_type_t cardType();
  uint64_t cardSize();
  size_t numSectors() { return static_cast<size_t>(cardSize() / 512); }
  size_t sectorSize() { return cardSize() ? 512 : 0; }
  uint64_t totalBytes();
  uint64_t usedBytes();
};
}  // namespace fs
extern fs::SDFS SD;
#define SDFileSystem SD
