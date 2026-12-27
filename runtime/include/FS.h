// Files. On the board they are in the flash memory or on a card. Here they are in a folder of this computer, see src/files.cpp.
#pragma once
#include <memory>
#include "Arduino.h"

#define FILE_READ "r"
#define FILE_WRITE "w"
#define FILE_APPEND "a"

namespace fs {

enum SeekMode { SeekSet = 0, SeekCur = 1, SeekEnd = 2 };
class FileImpl;
class FSImpl;
typedef std::shared_ptr<FileImpl> FileImplPtr;
typedef std::shared_ptr<FSImpl> FSImplPtr;

class File : public Stream {
 public:
  File(FileImplPtr p = FileImplPtr()) : p_(p) { timeout_ = 0; }
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t *data, size_t size) override;
  using Print::write;
  int available() override;
  int read() override { uint8_t c; return read(&c, 1) == 1 ? c : -1; }
  size_t read(uint8_t *out, size_t size);
  int peek() override;
  void flush() override;
  size_t readBytes(char *out, size_t size) override { return read(reinterpret_cast<uint8_t *>(out), size); }
  size_t readBytes(uint8_t *out, size_t size) override { return read(out, size); }
  bool seek(uint32_t position, SeekMode mode = SeekSet);
  size_t position() const;
  size_t size() const;
  bool setBufferSize(size_t) { return p_ != nullptr; }
  void close();
  operator bool() const;
  time_t getLastWrite();
  const char *path() const;
  const char *name() const;
  bool isDirectory();
  File openNextFile(const char *mode = FILE_READ);
  String getNextFileName(bool *isDirectory = nullptr);
  bool seekDir(long position);
  void rewindDirectory();

 private:
  FileImplPtr p_;
};

class FS {
 public:
  FS(FSImplPtr p) : p_(p) {}
  File open(const char *path, const char *mode = FILE_READ, bool create = false);
  File open(const String &path, const char *mode = FILE_READ, bool create = false) { return open(path.c_str(), mode, create); }
  bool exists(const char *path);
  bool exists(const String &path) { return exists(path.c_str()); }
  bool remove(const char *path);
  bool remove(const String &path) { return remove(path.c_str()); }
  bool rename(const char *from, const char *to);
  bool rename(const String &from, const String &to) { return rename(from.c_str(), to.c_str()); }
  bool mkdir(const char *path);
  bool mkdir(const String &path) { return mkdir(path.c_str()); }
  bool rmdir(const char *path);
  bool rmdir(const String &path) { return rmdir(path.c_str()); }
  const char *mountpoint();

 protected:
  FSImplPtr p_;
};

/** The three file systems in the flash have the same functions. The first begin() on a new board needs `true`: it prepares the memory. */
class SimFlashFS : public FS {
 public:
  SimFlashFS(const char *name, size_t size);
  bool begin(bool formatOnFail = false, const char *basePath = nullptr, uint8_t maxOpenFiles = 10, const char *partitionLabel = nullptr);
  bool format();
  size_t totalBytes();
  size_t usedBytes();
  size_t freeBytes() { return totalBytes() - usedBytes(); }
  void end();
};

}  // namespace fs

#ifndef FS_NO_GLOBALS
using fs::File;
using fs::FS;
using fs::SeekCur;
using fs::SeekEnd;
using fs::SeekMode;
using fs::SeekSet;
#endif
