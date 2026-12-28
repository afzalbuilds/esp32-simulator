// Saved settings live in one text file for each project: space, key, type and the bytes in hex.
#include <cstdio>
#include <fstream>
#include <map>
#include <mutex>
#include <sstream>

#include "../include/Arduino.h"
#include "../include/Preferences.h"
#include "../include/nvs_flash.h"
#include "port.h"
#include "sim.h"

typedef std::map<std::string, std::pair<int, std::string>> Space;
static std::recursive_mutex storeLock;
typedef std::lock_guard<std::recursive_mutex> Lock;
/** Names can be empty or have spaces, but the file has spaces between its columns. */
static std::string code(const std::string &name) {
  if (name.empty()) return "%";
  std::string out;
  for (unsigned char c : name) if (c <= ' ' || c == '%' || c == 127) { char hex[4]; snprintf(hex, sizeof hex, "%%%02X", c); out += hex; } else out += static_cast<char>(c);
  return out;
}
static std::string plain(const std::string &name) {
  if (name == "%") return "";
  std::string out;
  for (size_t i = 0; i < name.size(); i++) if (name[i] == '%' && i + 2 < name.size()) { out += static_cast<char>(strtol(name.substr(i + 1, 2).c_str(), nullptr, 16)); i += 2; } else out += name[i];
  return out;
}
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
      space = plain(space); key = plain(key);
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
    fprintf(f, "%s %s %d ", code(space.first).c_str(), code(e.first).c_str(), e.second.first);
    for (unsigned char c : e.second.second) fprintf(f, "%02x", c);
    fputc('\n', f);
  }
  fclose(f);
  if (!port::replaceFile(temporary.c_str(), path)) sim::hint("The simulator cannot save the settings: %s", path);
}
/** A name can have 15 characters. The board looks for a longer one with its first 15, but it never makes a new entry for it (measured, see test/board). */
static std::string cut(const char *name) { return std::string(name ? name : "").substr(0, 15); }
static bool tooLong(const char *name) { return strlen(name) > 15; }
static bool mayWrite(const Space &space, const char *key, const std::pair<int, std::string> &value) {
  if (!tooLong(key)) return true;
  auto old = space.find(cut(key));
  if (old != space.end() && old->second == value) return true;   // nothing to write, so nobody looks at the length
  sim::hint("Preferences: the key \"%s\" is longer than 15 characters. Nothing is saved.", key);
  return false;
}
static bool canOpen(const char *name) { return name && (!tooLong(name) || store().count(cut(name))); }

bool Preferences::begin(const char *name, bool readOnly, const char *) {
  Lock lock(storeLock);
  if (open_ || !name) return false;
  if (!canOpen(name)) { sim::hint("Preferences: the name \"%s\" is longer than 15 characters. Nothing is saved.", name); return false; }
  if (readOnly && !store().count(cut(name))) return false;  // as on the board: nothing there to read yet
  space_ = cut(name).c_str(); readOnly_ = readOnly; open_ = true;
  if (!readOnly) store()[space_];
  return true;
}
void Preferences::end() { open_ = false; }
bool Preferences::clear() { Lock lock(storeLock); if (!open_ || readOnly_) return false; store()[space_].clear(); save(); return true; }
bool Preferences::remove(const char *key) { Lock lock(storeLock); if (!open_ || readOnly_ || !store()[space_].erase(cut(key))) return false; save(); return true; }
/** The board has 630 places of 32 bytes for all settings together. A number needs one, a text one more than its length, bytes two more. */
size_t Preferences::freeEntries() {
  Lock lock(storeLock);
  if (!open_) return 0;
  size_t taken = 0;
  for (auto &space : store()) { taken++; for (auto &e : space.second) { size_t size = e.second.second.size(); taken += e.second.first == PT_STR ? 1 + (size + 32) / 32 : e.second.first == PT_BLOB ? 2 + (size + 31) / 32 : 1; } }
  return taken < 630 ? 630 - taken : 0;
}
bool Preferences::isKey(const char *key) { Lock lock(storeLock); return open_ && key && !tooLong(key) && store()[space_].count(key); }
PreferenceType Preferences::getType(const char *key) { Lock lock(storeLock); return isKey(key) ? static_cast<PreferenceType>(store()[space_][key].first) : PT_INVALID; }
size_t Preferences::put(const char *key, PreferenceType type, const void *data, size_t size) {
  if (!open_ || readOnly_ || !key) return 0;
  if (type == PT_STR && size > 3999) { sim::hint("Preferences: a text can have at most 3999 characters. Nothing is saved."); return 0; }
  Lock lock(storeLock);
  std::pair<int, std::string> value(type, std::string(static_cast<const char *>(data), size));
  if (!mayWrite(store()[space_], key, value)) return 0;
  auto &slot = store()[space_][cut(key)];
  if (slot != value) { slot = value; save(); }
  return size;
}
const std::string *Preferences::find(const char *key, PreferenceType type) {
  Lock lock(storeLock);
  if (!open_) return nullptr;
  Space &space = store()[space_];
  auto e = space.find(cut(key));
  return e == space.end() || e->second.first != type ? nullptr : &e->second.second;
}
String Preferences::getString(const char *k, const String &d) { const std::string *v = find(k, PT_STR); return v ? String(*v) : d; }
size_t Preferences::getString(const char *k, char *out, size_t size) {
  const std::string *v = find(k, PT_STR);
  if (!v || v->size() + 1 > size) return 0;
  memcpy(out, v->c_str(), v->size() + 1);
  return v->size() + 1;
}
size_t Preferences::getStringLength(const char *k) { const std::string *v = find(k, PT_STR); return v ? v->size() + 1 : 0; }
size_t Preferences::getBytesLength(const char *k) { const std::string *v = find(k, PT_BLOB); return v ? v->size() : 0; }
size_t Preferences::getBytes(const char *k, void *out, size_t size) {
  const std::string *v = find(k, PT_BLOB);
  if (!v || v->size() > size) return 0;
  memcpy(out, v->data(), v->size());
  return v->size();
}

// ---------- the same settings with the functions of the ESP-IDF ----------
struct Handle { std::string space; bool readOnly; };
static std::map<nvs_handle_t, Handle> handles;
static nvs_handle_t lastHandle = 0;

esp_err_t nvs_open(const char *name, nvs_open_mode_t mode, nvs_handle_t *out) {
  Lock lock(storeLock);
  if (!name || !canOpen(name)) return ESP_ERR_NVS_INVALID_NAME;
  if (mode == NVS_READONLY && !store().count(cut(name))) return ESP_ERR_NVS_NOT_FOUND;
  store()[cut(name)];
  handles[*out = ++lastHandle] = {cut(name), mode == NVS_READONLY};
  return ESP_OK;
}
void nvs_close(nvs_handle_t handle) { Lock lock(storeLock); handles.erase(handle); }
esp_err_t nvs_commit(nvs_handle_t handle) { Lock lock(storeLock); return handles.count(handle) ? ESP_OK : ESP_ERR_NVS_INVALID_HANDLE; }
static esp_err_t writable(nvs_handle_t handle, Space **space) {
  auto h = handles.find(handle);
  if (h == handles.end()) return ESP_ERR_NVS_INVALID_HANDLE;
  if (h->second.readOnly) return ESP_ERR_NVS_READ_ONLY;
  *space = &store()[h->second.space];
  return ESP_OK;
}
esp_err_t nvs_erase_key(nvs_handle_t handle, const char *key) {
  Lock lock(storeLock);
  Space *space;
  if (esp_err_t e = writable(handle, &space)) return e;
  if (!space->erase(cut(key))) return ESP_ERR_NVS_NOT_FOUND;
  save();
  return ESP_OK;
}
esp_err_t nvs_erase_all(nvs_handle_t handle) { Lock lock(storeLock); Space *space; if (esp_err_t e = writable(handle, &space)) return e; space->clear(); save(); return ESP_OK; }
static esp_err_t setValue(nvs_handle_t handle, const char *key, int type, const void *data, size_t size) {
  Lock lock(storeLock);
  Space *space;
  if (esp_err_t e = writable(handle, &space)) return e;
  if (!key) return ESP_ERR_NVS_INVALID_NAME;
  std::pair<int, std::string> value(type, std::string(static_cast<const char *>(data), size));
  if (!mayWrite(*space, key, value)) return ESP_ERR_NVS_KEY_TOO_LONG;
  auto &slot = (*space)[cut(key)];
  if (slot != value) { slot = value; save(); }
  return ESP_OK;
}
static esp_err_t getValue(nvs_handle_t handle, const char *key, int type, const std::string **out) {
  auto h = handles.find(handle);
  if (h == handles.end()) return ESP_ERR_NVS_INVALID_HANDLE;
  Space &space = store()[h->second.space];
  auto e = space.find(cut(key));
  if (e == space.end()) return ESP_ERR_NVS_NOT_FOUND;
  if (e->second.first != type) return ESP_ERR_NVS_TYPE_MISMATCH;
  *out = &e->second.second;
  return ESP_OK;
}
#define NUMBER(name, type, kind) \
  esp_err_t nvs_set_##name(nvs_handle_t h, const char *k, type v) { return setValue(h, k, kind, &v, sizeof v); } \
  esp_err_t nvs_get_##name(nvs_handle_t h, const char *k, type *v) { \
    Lock lock(storeLock); \
    const std::string *s; \
    if (esp_err_t e = getValue(h, k, kind, &s)) return e; \
    memcpy(v, s->data(), min(sizeof *v, s->size())); \
    return ESP_OK; \
  }
NUMBER(i8, int8_t, PT_I8) NUMBER(u8, uint8_t, PT_U8) NUMBER(i16, int16_t, PT_I16) NUMBER(u16, uint16_t, PT_U16)
NUMBER(i32, int32_t, PT_I32) NUMBER(u32, uint32_t, PT_U32) NUMBER(i64, int64_t, PT_I64) NUMBER(u64, uint64_t, PT_U64)
esp_err_t nvs_set_str(nvs_handle_t h, const char *k, const char *v) { return setValue(h, k, PT_STR, v, strlen(v)); }
esp_err_t nvs_set_blob(nvs_handle_t h, const char *k, const void *v, size_t length) { return setValue(h, k, PT_BLOB, v, length); }
static esp_err_t getData(nvs_handle_t h, const char *k, int type, void *out, size_t *length, size_t more) {
  Lock lock(storeLock);
  const std::string *s;
  if (esp_err_t e = getValue(h, k, type, &s)) return e;
  size_t need = s->size() + more, room = *length;
  *length = need;
  if (!out) return ESP_OK;   // it only asked for the length
  if (room < need) return ESP_ERR_NVS_INVALID_LENGTH;
  memcpy(out, s->c_str(), need);
  return ESP_OK;
}
esp_err_t nvs_get_str(nvs_handle_t h, const char *k, char *out, size_t *length) { return getData(h, k, PT_STR, out, length, 1); }
esp_err_t nvs_get_blob(nvs_handle_t h, const char *k, void *out, size_t *length) { return getData(h, k, PT_BLOB, out, length, 0); }
esp_err_t nvs_flash_init(void) { return ESP_OK; }
esp_err_t nvs_flash_deinit(void) { return ESP_OK; }
esp_err_t nvs_flash_erase(void) { Lock lock(storeLock); store().clear(); handles.clear(); save(); return ESP_OK; }
