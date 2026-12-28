// Sleep, the memory that survives it, and questions about the chip.
#include <cstdio>
#include <string>
#include <vector>

#include "../include/Arduino.h"
#include "../include/driver/rtc_io.h"
#include "../include/esp_mac.h"
#include "../include/esp_now.h"
#include "../include/esp_wifi.h"
#include "../include/rom/rtc.h"
#include "port.h"
#include "sim.h"
#include "tasks.h"

using namespace sim;

// ---------- memory that survives deep sleep ----------
// All variables with RTC_DATA_ATTR are next to each other in the program. The linker knows where they begin and end.
RTC_DATA_ATTR static char firstData = 1;
RTC_NOINIT_ATTR static char firstKeep = 1;
#if defined(__APPLE__)
extern char dataBegin __asm("section$start$__DATA$__rtc_data"), dataEnd __asm("section$end$__DATA$__rtc_data");
extern char keepBegin __asm("section$start$__DATA$__rtc_keep"), keepEnd __asm("section$end$__DATA$__rtc_keep");
#elif defined(_WIN32)
__attribute__((section(".rtcd$a"), used)) char dataBegin = 0;
__attribute__((section(".rtcd$z"), used)) char dataEnd = 0;
__attribute__((section(".rtck$a"), used)) char keepBegin = 0;
__attribute__((section(".rtck$z"), used)) char keepEnd = 0;
#else
extern char dataBegin __asm("__start_rtc_data"), dataEnd __asm("__stop_rtc_data");
extern char keepBegin __asm("__start_rtc_keep"), keepEnd __asm("__stop_rtc_keep");
#endif
// All variables of a section at once. The memory check of the compiler does not like that, so it does not look here.
__attribute__((no_sanitize("address", "thread"))) static void copyAll(volatile char *to, const volatile char *from, size_t size) { while (size--) *to++ = *from++; }
static bool copyMemory(FILE *f, char *begin, char *end, bool save) {
  uint64_t size = static_cast<uint64_t>(end - begin), there = size;
  std::vector<char> data(size);
  if (save) { copyAll(data.data(), begin, size); return fwrite(&size, 8, 1, f) == 1 && fwrite(data.data(), 1, size, f) == size; }
  if (fread(&there, 8, 1, f) != 1 || there != size || fread(data.data(), 1, size, f) != size) return false;   // another program
  copyAll(begin, data.data(), size);
  return true;
}
void simSaveRtcMemory(bool sleep) {
  const char *path = getenv("SIM_RTC");
  FILE *f = path ? fopen(path, "wb") : nullptr;
  if (!f) return;
  fputc(sleep ? 'S' : 'R', f);
  copyMemory(f, &keepBegin, &keepEnd, true);
  if (sleep) copyMemory(f, &dataBegin, &dataEnd, true);
  fclose(f);
}
void simLoadRtcMemory() {
  firstData = firstKeep = 1;
  esp_reset_reason_t why = esp_reset_reason();
  const char *path = getenv("SIM_RTC");
  FILE *f = path && why != ESP_RST_POWERON ? fopen(path, "rb") : nullptr;
  if (!f) return;
  int kind = fgetc(f);
  if (copyMemory(f, &keepBegin, &keepEnd, false) && kind == 'S' && why == ESP_RST_DEEPSLEEP) copyMemory(f, &dataBegin, &dataEnd, false);
  fclose(f);
}

// ---------- sleep ----------
static struct Wake {
  bool timer = false, touch = false, gpio = false, ext0 = false;
  uint64_t us = 0, mask = 0, high = 0;      // ext1: its pins, and which of them wait for HIGH
  uint64_t deep = 0, deepHigh = 0;          // the same for esp_deep_sleep_enable_gpio_wakeup()
  int pin = 0, level = 0;
} wake;
static int cause = -1;
static uint32_t touchLimit[kPins];
static uint8_t levelWake[kPins];
esp_err_t esp_sleep_enable_timer_wakeup(uint64_t us) { wake.timer = true; wake.us = us; return ESP_OK; }
esp_err_t esp_sleep_enable_ext0_wakeup(gpio_num_t pin, int level) {
  if (!rtc_gpio_is_valid_gpio(pin)) { hint("GPIO %d cannot wake the board. Use %s.", static_cast<int>(pin), board.ext1Pins); return ESP_ERR_INVALID_ARG; }
  wake.ext0 = true; wake.pin = pin; wake.level = level != 0;
  return ESP_OK;
}
esp_err_t esp_sleep_enable_ext1_wakeup(uint64_t mask, esp_sleep_ext1_wakeup_mode_t mode) {
  for (int i = 0; i < kPins; i++) if (mask >> i & 1 && !rtc_gpio_is_valid_gpio(static_cast<gpio_num_t>(i))) { hint("GPIO %d cannot wake the board. Use %s.", i, board.ext1Pins); return ESP_ERR_INVALID_ARG; }
  wake.mask = mask; wake.high = mode == ESP_EXT1_WAKEUP_ANY_HIGH ? mask : 0;
  return ESP_OK;
}
esp_err_t esp_sleep_enable_ext1_wakeup_io(uint64_t mask, esp_sleep_ext1_wakeup_mode_t mode) {
  Wake old = wake;
  esp_err_t e = esp_sleep_enable_ext1_wakeup(old.mask | mask, mode);
  if (e == ESP_OK && board.ext1Each) wake.high = (old.high & ~mask) | (wake.high & mask);   // the pins from before keep their mode
  return e;
}
esp_err_t esp_deep_sleep_enable_gpio_wakeup(uint64_t mask, esp_deepsleep_gpio_wake_up_mode_t mode) {
  for (int i = 0; i < kPins; i++) if (mask >> i & 1 && !among(board.wakePins, i)) { hint("GPIO %d cannot wake the board. Use %s.", i, board.gpioWakePins); return ESP_ERR_INVALID_ARG; }
  if (!mask) return ESP_ERR_INVALID_ARG;
  wake.deep |= mask; wake.deepHigh = mode == ESP_GPIO_WAKEUP_GPIO_HIGH ? wake.deepHigh | mask : wake.deepHigh & ~mask;
  return ESP_OK;
}
esp_err_t esp_sleep_enable_touchpad_wakeup() { wake.touch = true; return ESP_OK; }
uint32_t simTouchLimit(uint32_t threshold);
void touchSleepWakeUpEnable(uint8_t pin, touch_value_t threshold) { if (simTouchChannel(pin) < 0) { touchRead(pin); return; } touchLimit[pin] = simTouchLimit(threshold); wake.touch = true; }
esp_err_t esp_sleep_enable_gpio_wakeup() { wake.gpio = true; return ESP_OK; }
esp_err_t gpio_wakeup_enable(gpio_num_t pin, gpio_int_type_t type) { if (pin < 0 || pin >= kPins || (type != GPIO_INTR_LOW_LEVEL && type != GPIO_INTR_HIGH_LEVEL)) return ESP_ERR_INVALID_ARG; levelWake[pin] = type == GPIO_INTR_LOW_LEVEL ? 1 : 2; return ESP_OK; }
esp_err_t gpio_wakeup_disable(gpio_num_t pin) { if (pin < 0 || pin >= kPins) return ESP_ERR_INVALID_ARG; levelWake[pin] = 0; return ESP_OK; }
esp_err_t esp_sleep_disable_wakeup_source(esp_sleep_source_t source) {
  bool all = source == ESP_SLEEP_WAKEUP_ALL;
  if (all || source == ESP_SLEEP_WAKEUP_TIMER) wake.timer = false;
  if (all || source == ESP_SLEEP_WAKEUP_EXT0) wake.ext0 = false;
  if (all || source == ESP_SLEEP_WAKEUP_EXT1) wake.mask = 0;
  if (all || source == ESP_SLEEP_WAKEUP_TOUCHPAD) wake.touch = false;
  if (all || source == ESP_SLEEP_WAKEUP_GPIO) { wake.gpio = false; wake.deep = 0; }
  return ESP_OK;
}
esp_err_t esp_sleep_pd_config(esp_sleep_pd_domain_t, esp_sleep_pd_option_t) { return ESP_OK; }
static uint64_t number(const char *name) { const char *v = getenv(name); return v ? strtoull(v, nullptr, 10) : 0; }
esp_sleep_wakeup_cause_t esp_sleep_get_wakeup_cause() { return static_cast<esp_sleep_wakeup_cause_t>(cause >= 0 ? cause : esp_reset_reason() == ESP_RST_DEEPSLEEP ? static_cast<int>(number("SIM_WAKE")) : 0); }
uint64_t esp_sleep_get_ext1_wakeup_status() { return esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_EXT1 ? number("SIM_WAKE_PINS") : 0; }
uint64_t esp_sleep_get_gpio_wakeup_status() { return esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_GPIO ? number("SIM_WAKE_PINS") : 0; }
int esp_sleep_get_touchpad_wakeup_status() { return esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TOUCHPAD ? static_cast<int>(number("SIM_WAKE_PINS")) : -1; }

void esp_deep_sleep_start() {
  std::string line = "sleep";   // server/session.mjs wakes the board
  if (wake.timer) line += " timer:" + std::to_string(wake.us);
  if (wake.ext0) line += " ext0:" + std::to_string(wake.pin) + ":" + std::to_string(wake.level) + ":" + std::to_string(pins[wake.pin].mode);
  if (wake.mask) for (int i = 0; i < kPins; i++) if (wake.mask >> i & 1) line += " ext1:" + std::to_string(i) + ":" + (wake.high >> i & 1 ? "1" : board.ext1Any ? "2" : "0") + ":" + std::to_string(pins[i].mode);
  if (wake.deep) for (int i = 0; i < kPins; i++) if (wake.deep >> i & 1) { bool high = wake.deepHigh >> i & 1; line += " gpio:" + std::to_string(i) + (high ? ":1:" : ":0:") + std::to_string(high ? INPUT_PULLDOWN : INPUT_PULLUP); }   // the chip switches these resistors on by itself
  if (wake.touch) for (int i = 0; i < kPins; i++) if (touchLimit[i]) line += " touch:" + std::to_string(i) + ":" + std::to_string(touchLimit[i]) + ":" + std::to_string(simTouchChannel(i));
  if (line == "sleep") hint("The board sleeps now, and nothing can wake it. Set a wake-up source before esp_deep_sleep_start(), or press EN.");
  simSaveRtcMemory(true);
  leaveProgram(line);
}
void esp_deep_sleep(uint64_t us) { esp_sleep_enable_timer_wakeup(us); esp_deep_sleep_start(); }
esp_err_t esp_light_sleep_start() {
  monitor().flush();
  sync();
  if (!wake.timer && !wake.ext0 && !wake.mask && !wake.touch && !wake.gpio) { hint("esp_light_sleep_start() needs a wake-up source."); return ESP_ERR_INVALID_STATE; }
  for (uint64_t end = realMicros() + wake.us;; port::sleep(500)) {
    if (wake.ext0 && pins[wake.pin].input == wake.level) { cause = ESP_SLEEP_WAKEUP_EXT0; return ESP_OK; }
    int all = 0, low = 0;
    bool woken = false;
    for (int i = 0; i < kPins; i++) {
      if (wake.mask >> i & 1) { if (wake.high >> i & 1) woken |= pins[i].input == kHigh; else { all++; low += pins[i].input == kLow; } }
      if (wake.gpio && levelWake[i] && pins[i].input == (levelWake[i] == 1 ? kLow : kHigh)) { cause = ESP_SLEEP_WAKEUP_GPIO; return ESP_OK; }
      if (wake.touch && touchLimit[i] && pins[i].touch >= 0 && pins[i].touch < static_cast<int>(touchLimit[i])) { cause = ESP_SLEEP_WAKEUP_TOUCHPAD; return ESP_OK; }
    }
    if (woken || (all && (board.ext1Any ? low > 0 : low == all))) { cause = ESP_SLEEP_WAKEUP_EXT1; return ESP_OK; }
    if (wake.timer && realMicros() >= end) { cause = ESP_SLEEP_WAKEUP_TIMER; return ESP_OK; }
    if (wake.timer && end - realMicros() < 1000) waitUntil(end);
  }
}

// ---------- the chip ----------
static uint32_t megahertz = static_cast<uint32_t>(board.mhz[0]);
uint32_t getCpuFrequencyMhz() { return megahertz; }
bool setCpuFrequencyMhz(uint32_t mhz) { for (int ok : board.mhz) if (ok && mhz == static_cast<uint32_t>(ok)) { megahertz = mhz; return true; } return false; }   // the sketch does not become slower
uint32_t getXtalFrequencyMhz() { return 40; }
uint32_t getApbFrequency() { return min<uint32_t>(megahertz, board.apb) * 1000000; }
float temperatureRead() { return 41.11f; }   // a real board on a table said 39 to 41
bool psramFound() { return board.psram[0] > 0; }
bool psramInit() { return psramFound(); }
static uint8_t boardNumber() { const char *n = getenv("SIM_BOARD"); return n ? static_cast<uint8_t>(atoi(n)) : 1; }
esp_err_t esp_efuse_mac_get_default(uint8_t *mac) { const uint8_t m[6] = {0x02, 0x5a, 0x5e, 0, 0, boardNumber()}; memcpy(mac, m, 6); return ESP_OK; }   // station, own network, Bluetooth and cable have this number, and the next three
static uint8_t otherMac[2][6]; static bool hasOther[2];   // esp_wifi_set_mac()
esp_err_t esp_wifi_set_mac(wifi_interface_t ifx, const uint8_t mac[6]) { if (!mac || ifx > 1 || mac[0] & 1) return ESP_ERR_INVALID_ARG; memcpy(otherMac[ifx], mac, 6); hasOther[ifx] = true; return ESP_OK; }
esp_err_t esp_read_mac(uint8_t *mac, esp_mac_type_t type) { if (type < 2 && hasOther[type]) memcpy(mac, otherMac[type], 6); else { esp_efuse_mac_get_default(mac); if (type < 4) mac[5] = static_cast<uint8_t>(mac[5] + type); } return ESP_OK; }
uint64_t EspClass::getEfuseMac() { uint64_t v = 0; esp_efuse_mac_get_default(reinterpret_cast<uint8_t *>(&v)); return v; }
RESET_REASON rtc_get_reset_reason(int) {
  switch (esp_reset_reason()) { case ESP_RST_DEEPSLEEP: return DEEPSLEEP_RESET; case ESP_RST_SW: case ESP_RST_PANIC: return SW_CPU_RESET; case ESP_RST_TASK_WDT: return TG0WDT_SYS_RESET; default: return POWERON_RESET; }
}
uint32_t EspClass::getCycleCount() { return esp_cpu_get_cycle_count(); }
const char *EspClass::getChipModel() { return board.model; }
uint8_t EspClass::getChipCores() { return static_cast<uint8_t>(board.cores); }
uint16_t EspClass::getChipRevision() { return static_cast<uint16_t>(board.revision); }
FlashMode_t EspClass::getFlashChipMode() { return board.slowFlash ? FM_DIO : FM_QIO; }
uint32_t EspClass::getCpuFreqMHz() { return static_cast<uint32_t>(board.mhz[0]); }
uint32_t EspClass::getFlashChipSize() { return board.flash; }
uint32_t EspClass::getHeapSize() { return board.heap[0]; }
uint32_t EspClass::getPsramSize() { return board.psram[0]; }
uint32_t EspClass::getFreePsram() { return board.psram[1]; }
uint32_t EspClass::getMinFreePsram() { return board.psram[2]; }
uint32_t EspClass::getMaxAllocPsram() { return board.psram[3]; }
void EspClass::deepSleep(uint64_t us) { esp_deep_sleep(us); }
// Memory. The program has the memory of the computer, so a sketch that needs too much does not crash here. But the numbers fall as on the board.
// A pointer has 8 bytes here instead of 4, so objects and texts count for a little more.
static size_t used() { return port::memoryInUse(); }
static size_t usedAtStart = 0;
static std::atomic<uint32_t> lowest{board.heap[2]};
static std::atomic<uint32_t> radioMemory{0};
void sim::radioTakes(uint32_t bytes) { radioMemory += bytes; }
void simStartMemory() { usedAtStart = used(); }
uint32_t EspClass::getFreeHeap() {
  size_t now = used(), more = now > usedAtStart ? now - usedAtStart : 0;
  more += radioMemory;
  uint32_t left = more < board.heap[1] ? board.heap[1] - static_cast<uint32_t>(more) : 0, before = lowest;
  while (left < before && !lowest.compare_exchange_weak(before, left)) {}
  if (left < 10000) hint("The sketch has used up its memory: ESP.getFreeHeap() is %u. A real board crashes at this point.", static_cast<unsigned>(left));
  return left;
}
uint32_t EspClass::getMinFreeHeap() { getFreeHeap(); return lowest; }
uint32_t EspClass::getMaxAllocHeap() { return min<uint32_t>(board.heap[3], getFreeHeap()); }   // the memory has several parts, and the biggest is this one
// A sketch that asks for PSRAM gets none on most boards. What is used of it is not counted, but a piece that is bigger than all of it is refused.
static size_t memory(uint32_t caps, int which) {
  if (caps & MALLOC_CAP_SPIRAM) return board.psram[which];
  return which == 0 ? ESP.getHeapSize() : which == 1 ? ESP.getFreeHeap() : which == 2 ? ESP.getMinFreeHeap() : ESP.getMaxAllocHeap();
}
static bool fits(size_t size, uint32_t caps) { return !(caps & MALLOC_CAP_SPIRAM) || (psramFound() && size <= board.psram[3]); }
void *heap_caps_malloc(size_t size, uint32_t caps) { return fits(size, caps) ? malloc(size) : nullptr; }
void *heap_caps_calloc(size_t count, size_t size, uint32_t caps) { return fits(count * size, caps) ? calloc(count, size) : nullptr; }
void *heap_caps_realloc(void *old, size_t size, uint32_t caps) { return fits(size, caps) ? realloc(old, size) : nullptr; }
void heap_caps_free(void *old) { free(old); }
void *ps_malloc(size_t size) { return heap_caps_malloc(size, MALLOC_CAP_SPIRAM); }
void *ps_calloc(size_t count, size_t size) { return heap_caps_calloc(count, size, MALLOC_CAP_SPIRAM); }
void *ps_realloc(void *old, size_t size) { return heap_caps_realloc(old, size, MALLOC_CAP_SPIRAM); }
size_t heap_caps_get_total_size(uint32_t caps) { return memory(caps, 0); }
size_t heap_caps_get_free_size(uint32_t caps) { return memory(caps, 1); }
size_t heap_caps_get_minimum_free_size(uint32_t caps) { return memory(caps, 2); }
size_t heap_caps_get_largest_free_block(uint32_t caps) { return memory(caps, 3); }
void heap_caps_get_info(multi_heap_info_t *i, uint32_t caps) { size_t some = memory(caps, 0) ? 1 : 0; *i = {memory(caps, 1), memory(caps, 0) - memory(caps, 1), memory(caps, 3), memory(caps, 2), some * 200, some * 10, some * 210}; }
bool heap_caps_check_integrity_all(bool) { return true; }
uint32_t esp_get_free_heap_size() { return ESP.getFreeHeap(); }
uint32_t esp_get_minimum_free_heap_size() { return ESP.getMinFreeHeap(); }
const char *esp_get_idf_version() { return "v5.5.2-729-g87912cd291"; }

const char *esp_err_to_name(esp_err_t e) {
  switch (e) {
    case ESP_OK: return "ESP_OK"; case ESP_FAIL: return "ESP_FAIL"; case ESP_ERR_NO_MEM: return "ESP_ERR_NO_MEM"; case ESP_ERR_INVALID_ARG: return "ESP_ERR_INVALID_ARG";
    case ESP_ERR_INVALID_STATE: return "ESP_ERR_INVALID_STATE"; case ESP_ERR_INVALID_SIZE: return "ESP_ERR_INVALID_SIZE"; case ESP_ERR_NOT_FOUND: return "ESP_ERR_NOT_FOUND";
    case ESP_ERR_NOT_SUPPORTED: return "ESP_ERR_NOT_SUPPORTED"; case ESP_ERR_TIMEOUT: return "ESP_ERR_TIMEOUT"; case ESP_ERR_NVS_NOT_FOUND: return "ESP_ERR_NVS_NOT_FOUND";
    case ESP_ERR_ESPNOW_NOT_INIT: return "ESP_ERR_ESPNOW_NOT_INIT"; case ESP_ERR_ESPNOW_ARG: return "ESP_ERR_ESPNOW_ARG"; case ESP_ERR_ESPNOW_NO_MEM: return "ESP_ERR_ESPNOW_NO_MEM";
    case ESP_ERR_ESPNOW_FULL: return "ESP_ERR_ESPNOW_FULL"; case ESP_ERR_ESPNOW_NOT_FOUND: return "ESP_ERR_ESPNOW_NOT_FOUND"; case ESP_ERR_ESPNOW_INTERNAL: return "ESP_ERR_ESPNOW_INTERNAL";
    case ESP_ERR_ESPNOW_EXIST: return "ESP_ERR_ESPNOW_EXIST"; case ESP_ERR_ESPNOW_IF: return "ESP_ERR_ESPNOW_IF"; case ESP_ERR_ESPNOW_CHAN: return "ESP_ERR_ESPNOW_CHAN";
    default: return "UNKNOWN ERROR";
  }
}
void simErrorCheck(esp_err_t e, const char *file, int line, const char *what) { fprintf(stderr, "ESP_ERROR_CHECK failed: %s in %s line %d: %s", esp_err_to_name(e), file, line, what); abort(); }
void esp_log_level_set(const char *, esp_log_level_t) {}
void simLog(char level, const char *tag, const char *format, ...) {
  char text[400];
  va_list args;
  va_start(args, format);
  vsnprintf(text, sizeof text, format, args);
  va_end(args);
  monitor().printf("%c (%lu) %s: %s\r\n", level, static_cast<unsigned long>(millis()), tag, text);
}
