// Files of the sketch. LittleFS, SPIFFS, FFat and the memory card are folders of this computer. The sketch never comes out of them.
#include <algorithm>
#include <cstdio>
#include <filesystem>
#include <mutex>
#include <vector>

#include "../include/Arduino.h"
#include "../include/EEPROM.h"
#include "../include/FFat.h"
#include "../include/LittleFS.h"
#include "../include/Preferences.h"
#include "../include/SD.h"
#include "../include/SPIFFS.h"
#include "sim.h"
#include "tasks.h"

namespace disk = std::filesystem;
using sim::hint;

/** A name of the board may have letters that Windows does not allow. They become %XX. The page translates them back, see server/files.mjs. */
static std::string toDisk(const std::string &name) {
  std::string out, first = name.substr(0, name.find('.'));
  for (char &c : first) c = static_cast<char>(toupper(static_cast<unsigned char>(c)));
  bool device = first == "CON" || first == "PRN" || first == "AUX" || first == "NUL" || (first.size() == 4 && (first.compare(0, 3, "COM") == 0 || first.compare(0, 3, "LPT") == 0) && isdigit(first[3]));
  for (size_t i = 0; i < name.size(); i++) {
    unsigned char c = static_cast<unsigned char>(name[i]);
    if (c < 32 || c > 126 || strchr("<>:\"|?*\\%", c) || (i + 1 == name.size() && (c == '.' || c == ' ')) || (device && !i)) { char code[4]; snprintf(code, sizeof code, "%%%02X", c); out += code; } else out += static_cast<char>(c);
  }
  return out;
}
static std::string fromDisk(const std::string &name) {
  std::string out;
  for (size_t i = 0; i < name.size(); i++) if (name[i] == '%' && i + 2 < name.size() + 0 && isxdigit(name[i + 1]) && isxdigit(name[i + 2])) { out += static_cast<char>(strtol(name.substr(i + 1, 2).c_str(), nullptr, 16)); i += 2; } else out += name[i];
  return out;
}

class fs::FSImpl {
 public:
  std::string name, folder, mount, label;     // folder "" = begin() was not called
  uint64_t size = 0;
  int files = 0, most = 10;
  uint64_t used = 0;                          // counted when a file is opened for writing
  bool flat = false, anyCase = false;
  std::function<bool()> there = [] { return true; };
  std::recursive_mutex m;

  bool ready(const char *path) {
    if (folder.empty()) { hint("%s.begin() must come before the first file.", label.c_str()); return false; }
    if (!there()) return false;
    if (!path || path[0] != '/') { hint("The file name \"%s\" must start with a slash: \"/%s\"", path ? path : "", path ? path : ""); return false; }
    if (flat && strlen(path) > 31) { hint("SPIFFS: the name \"%s\" is longer than 31 characters.", path); return false; }
    return true;
  }
  /** Where a file is on this computer. The flash knows big and small letters, a memory card does not. */
  bool find(const char *path, disk::path *out, bool *folderThere = nullptr) {
    std::vector<std::string> parts;
    std::string part;
    for (const char *c = path;; c++) {
      if (*c && *c != '/') { part += *c; continue; }
      if (part == "..") return false;
      if (!part.empty() && part != ".") parts.push_back(toDisk(part));
      part.clear();
      if (!*c) break;
    }
    disk::path at = folder;
    bool all = true;
    if (folderThere) *folderThere = true;
    for (size_t i = 0; i < parts.size(); i++) {
      std::string real;
      std::error_code e;
      if (all) for (auto &entry : disk::directory_iterator(at, e)) {
        std::string n = entry.path().filename().string();
        if (n == parts[i] || (anyCase && strcasecmp(n.c_str(), parts[i].c_str()) == 0)) { real = n; break; }
      }
      if (real.empty()) { all = false; if (folderThere && i + 1 < parts.size()) *folderThere = false; }
      at /= real.empty() ? parts[i] : real;
    }
    *out = at;
    return all;
  }
  /** The flash has blocks of 4096 bytes. LittleFS keeps a small file together with its name, a folder needs two blocks,
   *  and each block of a big file but the first one also has some numbers of 4 bytes. */
  uint64_t blocks(uint64_t bytes, bool folderEntry) {
    if (name != "littlefs") return folderEntry ? 1 : (bytes + 4095) / 4096;
    if (folderEntry) return 2;
    if (bytes <= 512) return 0;
    uint64_t n = 1;
    for (uint64_t room = 4096; room < bytes; n++) room += 4096 - 4 * static_cast<uint64_t>(__builtin_ctzll(n) + 1);
    return n;
  }
  uint64_t count() {
    uint64_t sum = 8192;
    std::error_code e;
    for (auto &entry : disk::recursive_directory_iterator(folder, e)) { bool file = entry.is_regular_file(e); sum += 4096 * blocks(file ? static_cast<uint64_t>(entry.file_size(e)) : 0, !file); }
    return used = min<uint64_t>(sum, size);
  }
};

class fs::FileImpl {
 public:
  fs::FSImplPtr system;
  FILE *f = nullptr;
  bool folder = false, writes = false, wrote = false;
  size_t fresh = 0;   // bytes that are not in the flash yet
  std::string path, real;
  std::vector<std::string> names;   // of a folder
  size_t next = 0;
  ~FileImpl() { close(); }
  void close() { if (f) { fclose(f); f = nullptr; system->files--; } folder = false; }
  size_t size() { long at = ftell(f); fseek(f, 0, SEEK_END); long end = ftell(f); fseek(f, at, SEEK_SET); return end < 0 ? 0 : static_cast<size_t>(end); }
  /** Between reading and writing, the C library wants a new position. */
  void turn(bool write) { if (wrote != write) { fseek(f, 0, SEEK_CUR); wrote = write; } }
};

typedef std::lock_guard<std::recursive_mutex> Lock;

fs::File fs::FS::open(const char *path, const char *mode, bool create) {
  sim::checkpoint();
  Lock lock(p_->m);
  if (!p_->ready(path)) return File();
  disk::path real;
  bool folderThere, there = p_->find(path, &real, &folderThere);
  std::error_code e;
  std::string clean = path;
  while (clean.size() > 1 && clean.back() == '/') clean.pop_back();
  auto f = std::make_shared<FileImpl>();
  f->system = p_; f->path = clean; f->real = real.string();
  bool reads = !mode || mode[0] == 'r';
  if (there && disk::is_directory(real, e)) {
    if (!reads) return File();
    f->folder = true;
    for (auto &entry : disk::directory_iterator(real, e)) f->names.push_back(fromDisk(entry.path().filename().string()));
    std::sort(f->names.begin(), f->names.end());
    return File(f);
  }
  if (reads && !there) return File();
  if (!there && !folderThere) {
    if (!create && !p_->flat) { hint("The folder of \"%s\" does not exist. Make it with %s.mkdir() first.", path, p_->label.c_str()); return File(); }
    disk::create_directories(real.parent_path(), e);
  }
  if (p_->files >= p_->most) { hint("%s: more than %d files are open. Close files with close().", p_->label.c_str(), p_->most); return File(); }
  std::string how = mode && *mode ? mode : "r";
  f->writes = how[0] != 'r' || how.find('+') != std::string::npos;
  if (how.find('b') == std::string::npos) how.insert(1, "b");
  if (f->writes) p_->count();
  f->f = fopen(f->real.c_str(), how.c_str());
  if (!f->f) return File();
  p_->files++;
  if (how[0] == 'a') fseek(f->f, 0, SEEK_END);
  return File(f);
}
bool fs::FS::exists(const char *path) { Lock lock(p_->m); disk::path real; return p_->ready(path) && p_->find(path, &real); }
bool fs::FS::remove(const char *path) {
  Lock lock(p_->m);
  disk::path real;
  std::error_code e;
  return p_->ready(path) && p_->find(path, &real) && !disk::is_directory(real, e) && disk::remove(real, e);
}
bool fs::FS::rename(const char *from, const char *to) {
  Lock lock(p_->m);
  disk::path a, b;
  std::error_code e;
  bool folderThere;
  if (!p_->ready(from) || !p_->ready(to) || !p_->find(from, &a)) return false;
  bool there = p_->find(to, &b, &folderThere);
  if (there && p_->anyCase && a != b) return false;   // a card does not replace a file
  if (!folderThere) { if (!p_->flat) return false; disk::create_directories(b.parent_path(), e); }
  disk::rename(a, b, e);
  return !e;
}
bool fs::FS::mkdir(const char *path) {
  Lock lock(p_->m);
  disk::path real;
  std::error_code e;
  bool folderThere;
  if (!p_->ready(path)) return false;
  if (p_->find(path, &real, &folderThere)) return disk::is_directory(real, e);
  return folderThere && disk::create_directory(real, e);
}
bool fs::FS::rmdir(const char *path) {
  Lock lock(p_->m);
  disk::path real;
  std::error_code e;
  return p_->ready(path) && p_->find(path, &real) && disk::is_directory(real, e) && real != disk::path(p_->folder) && disk::remove(real, e);
}
const char *fs::FS::mountpoint() { return p_->folder.empty() ? nullptr : p_->mount.c_str(); }

size_t fs::File::write(const uint8_t *data, size_t size) {
  if (!p_ || !p_->f) return 0;
  Lock lock(p_->system->m);
  if (!p_->writes) { hint("\"%s\" is open for reading. Open it with FILE_WRITE or FILE_APPEND.", p_->path.c_str()); return 0; }
  if (!p_->system->there()) return 0;
  if (p_->system->used + size > p_->system->size) { hint("%s is full.", p_->system->label.c_str()); return 0; }
  p_->turn(true);
  p_->system->used += size;
  p_->fresh += size;
  return fwrite(data, 1, size, p_->f);
}
int fs::File::available() { if (!p_ || !p_->f) return 0; Lock lock(p_->system->m); return static_cast<int>(p_->size() - static_cast<size_t>(ftell(p_->f))); }
size_t fs::File::read(uint8_t *out, size_t size) {
  if (!p_ || !p_->f) return 0;
  Lock lock(p_->system->m);
  if (!p_->system->there()) return 0;
  p_->turn(false);
  return fread(out, 1, size, p_->f);
}
int fs::File::peek() { if (!p_ || !p_->f) return -1; Lock lock(p_->system->m); p_->turn(false); int c = fgetc(p_->f); if (c == EOF) { clearerr(p_->f); return -1; } fseek(p_->f, -1, SEEK_CUR); return c; }
void fs::File::flush() { if (p_ && p_->f) { fflush(p_->f); p_->fresh = 0; } }
bool fs::File::seek(uint32_t position, SeekMode mode) {
  if (!p_ || !p_->f) return false;
  Lock lock(p_->system->m);
  return fseek(p_->f, mode == SeekSet ? static_cast<long>(position) : static_cast<long>(static_cast<int32_t>(position)), mode == SeekSet ? SEEK_SET : mode == SeekCur ? SEEK_CUR : SEEK_END) == 0;
}
size_t fs::File::position() const { return p_ && p_->f ? static_cast<size_t>(ftell(p_->f)) : static_cast<size_t>(-1); }
/** As on the board: bytes that were just written count after flush() or close(). */
size_t fs::File::size() const { if (!p_ || !p_->f) return 0; Lock lock(p_->system->m); size_t all = p_->size(); return all - min(all, p_->fresh); }
void fs::File::close() { if (p_) { p_->close(); p_.reset(); } }
fs::File::operator bool() const { return p_ && (p_->f || p_->folder); }
time_t fs::File::getLastWrite() {
  if (!*this) return 0;
  flush();
  std::error_code e;
  auto t = disk::last_write_time(p_->real, e);
  if (e) return 0;
  return std::chrono::system_clock::to_time_t(std::chrono::time_point_cast<std::chrono::system_clock::duration>(t - disk::file_time_type::clock::now() + std::chrono::system_clock::now()));
}
const char *fs::File::path() const { return p_ ? p_->path.c_str() : nullptr; }
const char *fs::File::name() const { if (!p_) return nullptr; size_t slash = p_->path.rfind('/'); return p_->path.size() == 1 ? p_->path.c_str() : p_->path.c_str() + slash + 1; }
bool fs::File::isDirectory() { return p_ && p_->folder; }
fs::File fs::File::openNextFile(const char *mode) {
  if (!p_ || !p_->folder || p_->next >= p_->names.size()) return File();
  std::string path = (p_->path == "/" ? "" : p_->path) + "/" + p_->names[p_->next++];
  return fs::FS(p_->system).open(path.c_str(), mode);
}
String fs::File::getNextFileName(bool *isDirectory) {
  if (!p_ || !p_->folder || p_->next >= p_->names.size()) return String();
  std::string path = (p_->path == "/" ? "" : p_->path) + "/" + p_->names[p_->next++];
  disk::path real;
  std::error_code e;
  if (isDirectory) *isDirectory = p_->system->find(path.c_str(), &real) && disk::is_directory(real, e);
  return String(path);
}
bool fs::File::seekDir(long position) { if (!p_ || !p_->folder || position < 0 || static_cast<size_t>(position) > p_->names.size()) return false; p_->next = static_cast<size_t>(position); return true; }
void fs::File::rewindDirectory() { if (p_) p_->next = 0; }

// ---------- in the flash ----------
static std::string flashFolder(const std::string &name) { const char *base = getenv("SIM_FILES"); return std::string(base ? base : "files") + "/" + name; }
fs::SimFlashFS::SimFlashFS(const char *name, size_t size) : FS(std::make_shared<FSImpl>()) {
  p_->label = name; p_->size = size;
  for (const char *c = name; *c; c++) p_->name += static_cast<char>(tolower(*c));
  p_->flat = p_->name == "spiffs"; p_->anyCase = p_->name == "ffat"; p_->mount = "/" + p_->name;
}
bool fs::SimFlashFS::begin(bool formatOnFail, const char *basePath, uint8_t maxOpenFiles, const char *) {
  Lock lock(p_->m);
  std::error_code e;
  std::string folder = flashFolder(p_->name);
  if (p_->name == "ffat" && !sim::board.fat) hint("FFat needs a partition for it. In the Arduino IDE choose Tools > Partition Scheme, one with FATFS.");
  if (p_->name != "ffat" && (sim::board.fat || !sim::board.files)) hint("%s needs a partition for it. In the Arduino IDE choose Tools > Partition Scheme, one with SPIFFS%s.", p_->label.c_str(), sim::board.fat ? ", or use FFat" : "");
  if (!disk::is_directory(folder, e)) {
    if (!formatOnFail) { hint("%s.begin() found no file system. A new board needs %s.begin(true) once: it formats the memory.", p_->label.c_str(), p_->label.c_str()); return false; }
    disk::create_directories(folder, e);
    delay(300);
  }
  p_->folder = folder; p_->most = maxOpenFiles;
  if (basePath) p_->mount = basePath;
  p_->count();
  return true;
}
bool fs::SimFlashFS::format() {
  Lock lock(p_->m);
  std::error_code e;
  std::string folder = flashFolder(p_->name);
  disk::create_directories(folder, e);
  for (auto &entry : disk::directory_iterator(folder, e)) disk::remove_all(entry.path(), e);
  delay(300);
  return true;
}
size_t fs::SimFlashFS::totalBytes() { return p_->folder.empty() ? 0 : static_cast<size_t>(p_->size); }
size_t fs::SimFlashFS::usedBytes() { Lock lock(p_->m); return p_->folder.empty() ? 0 : static_cast<size_t>(p_->count()); }
void fs::SimFlashFS::end() { p_->folder.clear(); }
/** The room for files, as the board says it. Without a partition for it, a file system works here anyway, and a hint says so. Then it gets the usual size. */
static size_t room(bool fat, size_t usual) { return sim::board.files && sim::board.fat == fat ? sim::board.files : usual; }
/** SPIFFS keeps two blocks free, one of 16 pages in a block for its lists, and five bytes of each page. */
static size_t spiffs(size_t bytes) { return ((bytes / 4096 - 2) * 15 + 1) * 251; }
fs::LittleFSFS LittleFS("LittleFS", room(false, 0x160000));
fs::SPIFFSFS SPIFFS("SPIFFS", spiffs(room(false, 0x160000)));
fs::F_Fat FFat("FFat", room(true, 1028096));

// ---------- memory card ----------
static SPIClass *cardBus = nullptr;
static int cardPin = -1;   // CS
static uint64_t cardGigabytes = 0;
static std::string askForCard(const char *bus) { return bus ? sim::ask(std::string("sd ") + bus + " " + std::to_string(cardPin)) : ""; }
/** The card can be taken out while the sketch runs. */
static bool card() {
  static uint64_t asked = 0;
  static std::string before;
  const char *bus = cardBus ? cardBus->simBus() : nullptr;
  if (!bus) return false;
  if (asked && before == bus && sim::realMicros() - asked < 100000) return cardGigabytes > 0;
  asked = sim::realMicros(); before = bus;
  cardGigabytes = strtoull(askForCard(bus).c_str(), nullptr, 10);
  return cardGigabytes > 0;
}
fs::SDFS::SDFS() : FS(std::make_shared<FSImpl>()) { p_->label = "SD"; p_->name = "sd"; p_->anyCase = true; p_->there = card; }
bool fs::SDFS::begin(uint8_t ssPin, SPIClass &spi, uint32_t, const char *mountpoint, uint8_t maxFiles, bool) {
  Lock lock(p_->m);
  ssPin = static_cast<uint8_t>(sim::gpioOf(ssPin));
  spi.begin();
  cardBus = &spi; cardPin = ssPin;
  pinMode(ssPin, OUTPUT); digitalWrite(ssPin, HIGH);
  sim::sync();
  std::string answer = askForCard(spi.simBus());
  cardGigabytes = strtoull(answer.c_str(), nullptr, 10);
  if (!cardGigabytes) { delay(500); return false; }
  std::string id = answer.substr(min(answer.size(), answer.find(' ') + 1)), clean;
  for (char c : id) if (isalnum(static_cast<unsigned char>(c)) || c == '-' || c == '_') clean += c;
  std::error_code e;
  p_->folder = flashFolder("sd-" + clean);
  disk::create_directories(p_->folder, e);
  p_->mount = mountpoint; p_->most = maxFiles; p_->size = cardGigabytes * 990000000ULL;
  p_->count();
  return true;
}
void fs::SDFS::end() { p_->folder.clear(); cardBus = nullptr; cardGigabytes = 0; }
sdcard_type_t fs::SDFS::cardType() { return p_->folder.empty() || !card() ? CARD_NONE : cardGigabytes > 2 ? CARD_SDHC : CARD_SD; }
uint64_t fs::SDFS::cardSize() { return cardType() == CARD_NONE ? 0 : cardGigabytes * 1000000000ULL / 512 * 512; }
uint64_t fs::SDFS::totalBytes() { return cardType() == CARD_NONE ? 0 : p_->size; }
uint64_t fs::SDFS::usedBytes() { Lock lock(p_->m); return cardType() == CARD_NONE ? 0 : p_->count(); }
fs::SDFS SD;

// ---------- EEPROM ----------
EEPROMClass EEPROM;
bool EEPROMClass::good(int address, size_t size) {
  if (!data_) { hint("EEPROM.begin(size) must come first."); return false; }
  if (address >= 0 && address + size <= size_) return true;
  hint("EEPROM: address %d is outside of the %u bytes from EEPROM.begin().", address, static_cast<unsigned>(size_));
  return false;
}
bool EEPROMClass::begin(size_t size) {
  if (!size || size > 508000) return false;
  Preferences saved;
  uint8_t *data = new uint8_t[size];
  memset(data, 255, size);
  if (saved.begin("eeprom", true)) {
    std::string old(saved.getBytesLength(name_.c_str()), '\0');
    saved.getBytes(name_.c_str(), &old[0], old.size());
    memcpy(data, old.data(), min(size, old.size()));
  }
  delete[] data_;
  data_ = data; size_ = size; dirty_ = false;
  return true;
}
bool EEPROMClass::commit() {
  if (!data_) return false;
  if (!dirty_) return true;
  Preferences saved;
  dirty_ = !(saved.begin("eeprom") && saved.putBytes(name_.c_str(), data_, size_) == size_);
  return !dirty_;
}
void EEPROMClass::end() { commit(); delete[] data_; data_ = nullptr; size_ = 0; }
size_t EEPROMClass::readString(int address, char *out, size_t size) {
  if (!good(address, 1)) return 0;
  size_t n = 0;
  while (address + n < size_ && data_[address + n]) n++;
  if (address + n >= size_ || n >= size) return 0;
  memcpy(out, data_ + address, n + 1);
  return n;
}
String EEPROMClass::readString(int address) {
  if (!good(address, 1)) return String();
  size_t n = 0;
  while (address + n < size_ && data_[address + n]) n++;
  return address + n < size_ ? String(reinterpret_cast<const char *>(data_ + address), static_cast<unsigned int>(n)) : String();
}
