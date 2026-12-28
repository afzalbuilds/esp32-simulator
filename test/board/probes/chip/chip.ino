// What the chip says about itself, and how much memory there is.
#include "probe.h"
#include <esp_mac.h>
#include <esp_system.h>
#include <esp_heap_caps.h>
static uint8_t inRam[1000];
void setup() {
  uint32_t atStart = millis();
  begin(); { char *a = new char[20000]; uint32_t f = ESP.getFreeHeap(); delete[] a; num("heap.20000", ESP.getFreeHeap() - f); } inRam[0] = 1;
  num("setup.millis", atStart);
  say("model", "%s", ESP.getChipModel()); num("revision", ESP.getChipRevision()); num("cores", ESP.getChipCores()); num("mhz", ESP.getCpuFreqMHz()); num("xtal", getXtalFrequencyMhz()); num("apb", getApbFrequency());
  num("flash.size", ESP.getFlashChipSize()); num("flash.speed", ESP.getFlashChipSpeed()); num("flash.mode", ESP.getFlashChipMode()); say("sdk", "%s", ESP.getSdkVersion()); say("core", "%s", ESP.getCoreVersion());
  num("heap.size", ESP.getHeapSize()); num("heap.free", ESP.getFreeHeap()); num("heap.min", ESP.getMinFreeHeap()); num("heap.biggest", ESP.getMaxAllocHeap()); num("psram", ESP.getPsramSize()); num("psram.free", ESP.getFreePsram());
  num("heap.internal", heap_caps_get_free_size(MALLOC_CAP_INTERNAL)); num("heap.dma", heap_caps_get_free_size(MALLOC_CAP_DMA));
  num("sketch.free", ESP.getFreeSketchSpace()); say("sketch.md5", "%d letters", (int)ESP.getSketchMD5().length());
  num("reset.reason", esp_reset_reason()); num("wake.cause", esp_sleep_get_wakeup_cause());
  uint8_t m[4][6]; esp_efuse_mac_get_default(m[0]); esp_read_mac(m[1], ESP_MAC_WIFI_SOFTAP); esp_read_mac(m[2], ESP_MAC_BT); esp_read_mac(m[3], ESP_MAC_ETH);
  say("mac.steps", "%d %d %d", m[1][5] - m[0][5], m[2][5] - m[0][5], m[3][5] - m[0][5]); uint64_t e = ESP.getEfuseMac(); say("mac.efuse", "%d", (uint8_t)e == m[0][0] && (uint8_t)(e >> 40) == m[0][5]);
  void *a = malloc(1000); size_t after = ESP.getFreeHeap(); free(a); num("malloc.cost", (double)ESP.getFreeHeap() - after);
  void *b = malloc(200000); say("malloc.200000", "%s", b ? "possible" : "refused"); free(b); void *c = malloc(100000); say("malloc.100000", "%s", c ? "possible" : "refused"); free(c);
  say("malloc.0", "%s", malloc(0) ? "pointer" : "null");
  int pieces = 0; void *all[60]; while (pieces < 60 && (all[pieces] = malloc(10000))) pieces++; num("malloc.pieces", pieces); num("heap.when.full", ESP.getFreeHeap()); for (int i = 0; i < pieces; i++) free(all[i]);
  String s; bool ok = true; for (int i = 0; i < 20 && ok; i++) ok = s.reserve(20000 * (i + 1)); say("string.reserve", "%s", ok ? "never refused" : "refused"); s = String();
  num("stack.free", uxTaskGetStackHighWaterMark(NULL)); num("loop.stack", getArduinoLoopTaskStackSize()); num("temperature", temperatureRead(), 1); say("random", "%d", esp_random() != esp_random());
  num("mhz.set", setCpuFrequencyMhz(80)); num("mhz.after", getCpuFrequencyMhz()); uint32_t t = millis(); delay(100); num("mhz.delay", millis() - t); setCpuFrequencyMhz(240); num("mhz.wrong", setCpuFrequencyMhz(123));
  finish();
}
void loop() { delay(1000); }
