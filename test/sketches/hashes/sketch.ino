// Checksums, base64, and values that stay in the memory of the board (NVS and EEPROM).
#include <EEPROM.h>
#include <MD5Builder.h>
#include <Preferences.h>
#include <SHA1Builder.h>
#include <SHA2Builder.h>
#include <base64.h>
#include <esp_mac.h>
#include <mbedtls/md.h>
#include <nvs_flash.h>

void setup() {
  Serial.begin(115200);
  for (const char *text : {"", "abc", "The quick brown fox jumps over the lazy dog, and this text is longer than one block of 64 bytes."}) {
    MD5Builder md5; md5.begin(); md5.add(text); md5.calculate();
    SHA1Builder sha1; sha1.begin(); sha1.add((const uint8_t *)text, strlen(text)); sha1.calculate();
    SHA256Builder sha256; sha256.begin(); sha256.add(text); sha256.calculate();
    Serial.println(md5.toString() + " / " + sha1.toString() + " / " + sha256.toString());
  }
  unsigned char out[32];
  mbedtls_md_context_t c;
  mbedtls_md_init(&c);
  mbedtls_md_setup(&c, mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), 1);
  mbedtls_md_hmac_starts(&c, (const unsigned char *)"key", 3);
  mbedtls_md_hmac_update(&c, (const unsigned char *)"message", 7);
  mbedtls_md_hmac_finish(&c, out);
  mbedtls_md_free(&c);
  for (unsigned char b : out) Serial.printf("%02x", b);
  Serial.println();
  Serial.println(base64::encode("a") + " " + base64::encode("user:pass") + " " + base64::encode("abc"));

  nvs_flash_init();
  nvs_handle_t h;
  int32_t n = 0;
  size_t size = 0;
  char word[10];
  nvs_open("test", NVS_READWRITE, &h);
  esp_err_t first = nvs_get_i32(h, "count", &n);
  Serial.printf("count %d, not there yet: %d\n", (int)n, first == ESP_ERR_NVS_NOT_FOUND);
  nvs_set_i32(h, "count", n + 1);
  nvs_set_str(h, "word", "hello");
  nvs_commit(h);
  nvs_get_str(h, "word", nullptr, &size);
  nvs_get_str(h, "word", word, &size);
  Serial.printf("word %s, %u bytes, as a number: %d\n", word, (unsigned)size, nvs_get_i32(h, "word", &n) != ESP_OK ? -1 : (int)n);
  nvs_close(h);
  Preferences p;
  p.begin("test", true);   // the same place, with other functions
  Serial.printf("Preferences %d\n", (int)p.getInt("count"));
  p.end();

  EEPROM.begin(64);
  int starts = EEPROM.readInt(0);
  EEPROM.writeInt(0, starts == -1 ? 1 : starts + 1);
  EEPROM.commit();
  Serial.printf("EEPROM %d\n", starts);
}
void loop() { delay(100); }
