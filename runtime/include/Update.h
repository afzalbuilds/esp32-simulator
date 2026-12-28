// A new program over Wi-Fi, from an SD card or from anywhere else. In the usual way, the program comes from a .bin file of this simulator, see
// server/programs.mjs. It starts after ESP.restart(), as on the board.
#pragma once
#include <functional>
#include "Arduino.h"
#include "MD5Builder.h"
#include "esp_partition.h"
#define UPDATE_ERROR_OK 0
#define UPDATE_ERROR_WRITE 1
#define UPDATE_ERROR_ERASE 2
#define UPDATE_ERROR_READ 3
#define UPDATE_ERROR_SPACE 4
#define UPDATE_ERROR_SIZE 5
#define UPDATE_ERROR_STREAM 6
#define UPDATE_ERROR_MD5 7
#define UPDATE_ERROR_MAGIC_BYTE 8
#define UPDATE_ERROR_ACTIVATE 9
#define UPDATE_ERROR_NO_PARTITION 10
#define UPDATE_ERROR_BAD_ARGUMENT 11
#define UPDATE_ERROR_ABORT 12
#define UPDATE_ERROR_DECRYPT 13
#define UPDATE_ERROR_SIGN 14
#define UPDATE_SIZE_UNKNOWN 0xFFFFFFFF
#define U_FLASH 0
#define U_FLASHFS 100
#define U_SPIFFS 101
#define U_FATFS 102
#define U_LITTLEFS 103
#define U_AUTH 200
class UpdateClass {
 public:
  typedef std::function<void(size_t, size_t)> THandlerFunction_Progress;
  UpdateClass &onProgress(THandlerFunction_Progress fn) { onProgress_ = fn; return *this; }
  bool begin(size_t size = UPDATE_SIZE_UNKNOWN, int command = U_FLASH, int ledPin = -1, uint8_t ledOn = LOW, const char *label = nullptr);
  size_t write(uint8_t *data, size_t size);
  size_t write(Stream &data) { return writeStream(data); }
  size_t writeStream(Stream &data);
  bool end(bool evenIfRemaining = false);
  void abort() { fail(UPDATE_ERROR_ABORT); }
  bool setMD5(const char *expected, bool afterDecryption = true);
  String md5String() { return md5_.toString(); }
  void md5(uint8_t *result) { md5_.getBytes(result); }
  bool isRunning() { return size_ > 0; }
  bool isFinished() { return progress_ == size_; }
  bool hasError() { return error_ != UPDATE_ERROR_OK; }
  void clearError() { error_ = UPDATE_ERROR_OK; }
  uint8_t getError() { return error_; }
  const char *errorString();
  void printError(Print &out) { out.println(errorString()); }
  size_t size() { return size_; }
  size_t progress() { return progress_; }
  size_t remaining() { return size_ - progress_; }
  bool canRollBack();
  bool rollBack();

 private:
  void reset();
  void fail(uint8_t error) { reset(); error_ = error; }
  bool block();   // 4096 bytes, or the last ones
  THandlerFunction_Progress onProgress_;
  MD5Builder md5_;
  String expected_;
  uint8_t error_ = UPDATE_ERROR_OK, buffer_[4096], head_[128];
  size_t size_ = 0, progress_ = 0, waiting_ = 0;
  int led_ = -1;
  uint8_t ledOn_ = LOW;
};
extern UpdateClass Update;
