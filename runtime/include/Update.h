// New programs over Wi-Fi are not simulated. begin() says no, and a hint in the page says why.
#pragma once
#include <functional>
#include "Print.h"
#include "Stream.h"
#define UPDATE_SIZE_UNKNOWN 0xFFFFFFFF
#define U_FLASH 0
#define U_SPIFFS 100
#define U_AUTH 200
#define UPDATE_ERROR_OK 0
#define UPDATE_ERROR_WRITE 1
#define UPDATE_ERROR_ERASE 2
#define UPDATE_ERROR_SPACE 4
#define UPDATE_ERROR_SIZE 5
#define UPDATE_ERROR_NO_PARTITION 10
class UpdateClass {
 public:
  typedef std::function<void(size_t, size_t)> THandlerFunction_Progress;
  UpdateClass &onProgress(THandlerFunction_Progress) { return *this; }
  bool begin(size_t = UPDATE_SIZE_UNKNOWN, int = U_FLASH, int = -1, uint8_t = 0, const char * = nullptr);
  size_t write(uint8_t *, size_t) { return 0; }
  size_t writeStream(Stream &) { return 0; }
  bool end(bool = false) { return false; }
  void abort() {}
  bool setMD5(const char *) { return true; }
  bool isRunning() { return false; }
  bool isFinished() { return false; }
  bool hasError() { return true; }
  void clearError() {}
  uint8_t getError() { return UPDATE_ERROR_NO_PARTITION; }
  const char *errorString() { return "Updates over Wi-Fi are not simulated"; }
  void printError(Print &out) { out.println(errorString()); }
  size_t size() { return 0; }
  size_t progress() { return 0; }
  size_t remaining() { return 0; }
};
extern UpdateClass Update;
