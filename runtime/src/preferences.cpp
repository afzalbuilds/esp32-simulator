// Saved settings live in one text file for each project: space, key, type and the bytes in hex.
#include <cstdio>
#include <fstream>
#include <map>
#include <sstream>

#include "../include/Arduino.h"
#include "../include/Preferences.h"
#include "port.h"
#include "sim.h"

typedef std::map<std::string, std::pair<int, std::string>> Space;
static std::map<std::string, Space> &store() {
  static std::map<std::string, Space> all;
  static bool loaded = false;
  if (!loaded) {
    loaded = true;
    std::ifstream in(getenv("SIM_NVS") ? getenv("SIM_NVS") : "");
    std::string space, key, hex;
    int type;
    for (std::string line; std::getline(in, line);) {
      std::istringstream s(line);
      if (!(s >> space >> key >> type)) continue;
      hex.clear();
      s >> hex;
      std::string data;
      for (size_t i = 0; i + 1 < hex.size(); i += 2) data += static_cast<char>(strtol(hex.substr(i, 2).c_str(), nullptr, 16));
      all[space][key] = {type, data};
    }
  }
  return all;
}
static void save() {
  const char *path = getenv("SIM_NVS");
  if (!path) return;
  std::string temporary = std::string(path) + ".new";
  FILE *f = fopen(temporary.c_str(), "wb");
  if (!f) { sim::hint("The simulator cannot save the settings: %s", path); return; }
  for (auto &space : store()) for (auto &e : space.second) {
    fprintf(f, "%s %s %d ", space.first.c_str(), e.first.c_str(), e.second.first);
    for (unsigned char c : e.second.second) fprintf(f, "%02x", c);
    fputc('\n', f);
  }
  fclose(f);
  if (!port::replaceFile(temporary.c_str(), path)) sim::hint("The simulator cannot save the settings: %s", path);
}
static bool good(const char *name, const char *what) {
  if (!name || !*name) return false;
  if (strlen(name) <= 15) return true;
  sim::hint("Preferences: the %s \"%s\" is longer than 15 characters. Nothing is saved.", what, name);
  return false;
}

bool Preferences::begin(const char *name, bool readOnly, const char *) {
  if (open_ || !good(name, "name")) return false;
  if (readOnly && !store().count(name)) return false;  // as on the board: nothing there to read yet
  space_ = name; readOnly_ = readOnly; open_ = true;
  if (!readOnly) store()[space_];
  return true;
}
void Preferences::end() { open_ = false; }
bool Preferences::clear() { if (!open_ || readOnly_) return false; store()[space_].clear(); save(); return true; }
bool Preferences::remove(const char *key) { if (!open_ || readOnly_ || !store()[space_].erase(key)) return false; save(); return true; }
bool Preferences::isKey(const char *key) { return open_ && store()[space_].count(key); }
PreferenceType Preferences::getType(const char *key) { return isKey(key) ? static_cast<PreferenceType>(store()[space_][key].first) : PT_INVALID; }
size_t Preferences::put(const char *key, PreferenceType type, const void *data, size_t size) {
  if (!open_ || readOnly_ || !good(key, "key")) return 0;
  std::pair<int, std::string> value(type, std::string(static_cast<const char *>(data), size));
  auto &slot = store()[space_][key];
  if (slot != value) { slot = value; save(); }
  return size;
}
const std::string *Preferences::find(const char *key, PreferenceType type) {
  if (!isKey(key) || store()[space_][key].first != type) return nullptr;
  return &store()[space_][key].second;
}
String Preferences::getString(const char *k, const String &d) { const std::string *v = find(k, PT_STR); return v ? String(*v) : d; }
size_t Preferences::getString(const char *k, char *out, size_t size) {
  const std::string *v = find(k, PT_STR);
  if (!v || v->size() + 1 > size) return 0;
  memcpy(out, v->c_str(), v->size() + 1);
  return v->size() + 1;
}
size_t Preferences::getBytesLength(const char *k) { const std::string *v = find(k, PT_BLOB); return v ? v->size() : 0; }
size_t Preferences::getBytes(const char *k, void *out, size_t size) {
  const std::string *v = find(k, PT_BLOB);
  if (!v || v->size() > size) return 0;
  memcpy(out, v->data(), v->size());
  return v->size();
}
