#pragma once
#include "BLEDevice.h"
class BLEUtils {
 public:
  /** Bytes as hex text. target = nullptr: the caller must free() the result. */
  static char *buildHexData(uint8_t *target, const uint8_t *source, uint8_t length) {
    char *out = target ? reinterpret_cast<char *>(target) : static_cast<char *>(malloc(length * 2 + 1));
    for (int i = 0; i < length; i++) snprintf(out + i * 2, 3, "%02x", source[i]);
    out[length * 2] = 0;
    return out;
  }
};
