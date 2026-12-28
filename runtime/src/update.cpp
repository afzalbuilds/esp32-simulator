// New programs: which one runs, which one starts next, and how a new one comes in. The programs themselves are on the computer, see server/programs.mjs.
#include <cstdlib>
#include <cstring>
#include "../include/Arduino.h"
#include "../include/ArduinoOTA.h"
#include "../include/HTTPUpdate.h"
#include "../include/HTTPUpdateServer.h"
#include "../include/SHA2Builder.h"
#include "../include/Update.h"
#include "../include/esp_ota_ops.h"
#include "board.h"
#include "sim.h"
using namespace std;

// ---------- places in the flash memory ----------
static uint32_t nextApp() { return (0x10000 + sim::board.app + 0xffff) & ~0xffffu; }
static esp_partition_t place(esp_partition_type_t type, int subtype, uint32_t address, uint32_t size, const char *label) {
  esp_partition_t p = {type, static_cast<esp_partition_subtype_t>(subtype), address, size, 4096, "", false, false};
  strlcpy(p.label, label, sizeof p.label);
  return p;
}
static const esp_partition_t *app(int n) {
  static const esp_partition_t apps[2] = {place(ESP_PARTITION_TYPE_APP, sim::board.ota || sim::board.files ? ESP_PARTITION_SUBTYPE_APP_OTA_0 : ESP_PARTITION_SUBTYPE_APP_FACTORY, 0x10000, sim::board.app, "app0"),
    place(ESP_PARTITION_TYPE_APP, ESP_PARTITION_SUBTYPE_APP_OTA_1, nextApp(), sim::board.app, "app1")};
  return n == 0 || sim::board.ota ? &apps[n] : nullptr;
}
static int number(const char *name) { const char *v = getenv(name); return v ? atoi(v) : 0; }
static int bootApp = number("SIM_APP");
static bool otherIs = number("SIM_APP_OTHER");   // the other place has a program, too

const esp_partition_t *esp_ota_get_running_partition() { static const int running = number("SIM_APP"); return app(running); }
const esp_partition_t *esp_ota_get_boot_partition() { return app(bootApp); }
const esp_partition_t *esp_ota_get_next_update_partition(const esp_partition_t *from) { return sim::board.ota ? app((from ? from : esp_ota_get_running_partition()) == app(0) ? 1 : 0) : nullptr; }
const esp_partition_t *esp_partition_find_first(esp_partition_type_t type, esp_partition_subtype_t subtype, const char *label) {
  static const esp_partition_t files = place(ESP_PARTITION_TYPE_DATA, sim::board.fat ? ESP_PARTITION_SUBTYPE_DATA_FAT : ESP_PARTITION_SUBTYPE_DATA_SPIFFS, sim::board.ota ? 2 * nextApp() - 0x10000 : nextApp(), sim::board.files, sim::board.fat ? "ffat" : "spiffs");
  for (const esp_partition_t *p : {app(0), app(1), sim::board.files ? &files : nullptr})
    if (p && (type == ESP_PARTITION_TYPE_ANY || type == p->type) && (subtype == ESP_PARTITION_SUBTYPE_ANY || subtype == p->subtype) && (!label || !strcmp(label, p->label))) return p;
  return nullptr;
}

uint32_t EspClass::getFreeSketchSpace() { const esp_partition_t *p = esp_ota_get_next_update_partition(nullptr); return p ? p->size : 0; }

// ---------- a new program ----------
/** The computer looks at the start of the file, and gets the program ready. False: it cannot run, and a hint says why. */
static bool takes(const uint8_t *head, size_t size) {
  const string answer = sim::ask("program " + sim::hex(string(reinterpret_cast<const char *>(head), 128)) + " " + to_string(size));
  if (answer != "ok") return false;
  bootApp = esp_ota_get_running_partition() == app(0) ? 1 : 0;
  return otherIs = true;
}
static bool boots(const esp_partition_t *p) {
  if (!p || (p != esp_ota_get_running_partition() && !otherIs)) return false;
  bootApp = p == app(0) ? 0 : 1;
  return sim::ask("boot " + to_string(bootApp)) == "ok";
}

UpdateClass Update;
void UpdateClass::reset() {
  size_ = progress_ = waiting_ = 0;
  if (led_ != -1) digitalWrite(led_, !ledOn_);
}
bool UpdateClass::begin(size_t size, int command, int ledPin, uint8_t ledOn, const char *) {
  if (size_) return false;
  led_ = ledPin; ledOn_ = ledOn ? HIGH : LOW;
  reset();
  error_ = UPDATE_ERROR_OK; expected_ = "";
  if (!size) { error_ = UPDATE_ERROR_SIZE; return false; }
  if (command != U_FLASH) {
    const bool known = command >= U_FLASHFS && command <= U_LITTLEFS;
    if (known) sim::hint("Update can only bring a new program here, and not a picture of the file system. Use the tab Files, or real hardware mode.");
    error_ = known ? UPDATE_ERROR_NO_PARTITION : UPDATE_ERROR_BAD_ARGUMENT;
    return false;
  }
  const esp_partition_t *to = esp_ota_get_next_update_partition(nullptr);
  if (!to) {
    sim::hint("The Partition Scheme of this board has only one place for a program. So a new program over Wi-Fi has no room. Choose another Partition Scheme in the menu Tools.");
    error_ = UPDATE_ERROR_NO_PARTITION;
    return false;
  }
  if (size != UPDATE_SIZE_UNKNOWN && size > to->size) { error_ = UPDATE_ERROR_SIZE; return false; }
  size_ = size == UPDATE_SIZE_UNKNOWN ? to->size : size;
  md5_ = MD5Builder(); md5_.begin();
  return true;
}
bool UpdateClass::setMD5(const char *expected, bool) { if (strlen(expected) != 32) return false; expected_ = expected; expected_.toLowerCase(); return true; }
bool UpdateClass::block() {
  if (!progress_) {
    if (buffer_[0] != 0xE9) {   // the official library then thinks that the file is encrypted, and has no key
      sim::hint("This file is not a program: a .bin file of a program begins with the byte 0xE9. On the board, Update only says \"Decryption error\".");
      fail(UPDATE_ERROR_DECRYPT); return false;
    }
    memset(head_, 0, sizeof head_); memcpy(head_, buffer_, min(waiting_, sizeof head_));
    if (onProgress_) onProgress_(0, size_);
  }
  md5_.add(buffer_, waiting_);
  progress_ += waiting_; waiting_ = 0;
  if (onProgress_) onProgress_(progress_, size_);
  return true;
}
size_t UpdateClass::write(uint8_t *data, size_t size) {
  if (hasError() || !isRunning()) return 0;
  if (size > remaining()) { fail(UPDATE_ERROR_SPACE); return 0; }
  size_t left = size;
  while (waiting_ + left > sizeof buffer_) {
    const size_t part = sizeof buffer_ - waiting_;
    memcpy(buffer_ + waiting_, data + (size - left), part); waiting_ += part;
    if (!block()) return size - left;
    left -= part;
  }
  memcpy(buffer_ + waiting_, data + (size - left), left); waiting_ += left;
  if (waiting_ == remaining() && !block()) return size - left;
  return size;
}
size_t UpdateClass::writeStream(Stream &data) {
  if (hasError() || !isRunning()) return 0;
  if (led_ != -1) pinMode(led_, OUTPUT);
  size_t written = 0;
  while (remaining()) {
    if (led_ != -1) digitalWrite(led_, ledOn_);
    size_t n = 0;
    for (int tries = 0; !(n = data.readBytes(buffer_ + waiting_, min(sizeof buffer_ - waiting_, remaining() - waiting_))); delay(100)) if (++tries >= 300) { fail(UPDATE_ERROR_STREAM); return written; }
    if (led_ != -1) digitalWrite(led_, !ledOn_);
    waiting_ += n;
    if ((waiting_ == remaining() || waiting_ == sizeof buffer_) && !block()) return written;
    written += n;
    delay(1);
  }
  return written;
}
bool UpdateClass::end(bool evenIfRemaining) {
  if (hasError() || !size_) return false;
  if (!isFinished() && !evenIfRemaining) { fail(UPDATE_ERROR_ABORT); return false; }
  if (waiting_) block();   // a bad first byte is found here in a small file. The official library goes on, and then says "Flash Read Failed"
  const size_t size = size_ = progress_;
  md5_.calculate();
  if (expected_.length() && expected_ != md5_.toString()) { fail(UPDATE_ERROR_MD5); return false; }
  if (!size) { fail(UPDATE_ERROR_READ); return false; }
  if (!takes(head_, size)) { fail(UPDATE_ERROR_ACTIVATE); return false; }
  reset();
  return true;
}
const char *UpdateClass::errorString() {
  static const char *const texts[] = {"No Error", "Flash Write Failed", "Flash Erase Failed", "Flash Read Failed", "Not Enough Space", "Bad Size Given", "Stream Read Timeout", "MD5 Check Failed", "Wrong Magic Byte",
    "Could Not Activate The Firmware", "Partition Could Not be Found", "Bad Argument", "Aborted", "Decryption error"};
  return error_ < sizeof texts / sizeof *texts ? texts[error_] : "UNKNOWN";
}
bool UpdateClass::canRollBack() { return !size_ && sim::board.ota && otherIs; }
bool UpdateClass::rollBack() { return canRollBack() && boots(esp_ota_get_next_update_partition(nullptr)); }

// ---------- the same with the functions of ESP-IDF ----------
static struct { uint32_t handle = 0; bool open = false; size_t size = 0; uint8_t head[128]; } ota;
esp_err_t esp_ota_begin(const esp_partition_t *p, size_t, esp_ota_handle_t *handle) {
  if (!p || !handle) return ESP_ERR_INVALID_ARG;
  if (p == esp_ota_get_running_partition()) return ESP_ERR_OTA_PARTITION_CONFLICT;
  ota.open = true; ota.size = 0; memset(ota.head, 0, sizeof ota.head); *handle = ++ota.handle;
  return ESP_OK;
}
esp_err_t esp_ota_write(esp_ota_handle_t handle, const void *data, size_t size) {
  if (!data || !ota.open || handle != ota.handle) return ESP_ERR_INVALID_ARG;
  if (!ota.size && size && *static_cast<const uint8_t *>(data) != 0xE9) return ESP_ERR_OTA_VALIDATE_FAILED;
  if (ota.size < sizeof ota.head) memcpy(ota.head + ota.size, data, min(size, sizeof ota.head - ota.size));
  ota.size += size;
  return ESP_OK;
}
esp_err_t esp_ota_end(esp_ota_handle_t handle) {
  if (!ota.open || handle != ota.handle) return ESP_ERR_NOT_FOUND;
  ota.open = false;
  const int before = bootApp;
  if (!ota.size || !takes(ota.head, ota.size)) return ESP_ERR_OTA_VALIDATE_FAILED;
  bootApp = before; sim::ask("boot " + to_string(before));   // it starts only after esp_ota_set_boot_partition()
  return ESP_OK;
}
esp_err_t esp_ota_abort(esp_ota_handle_t handle) { if (!ota.open || handle != ota.handle) return ESP_ERR_NOT_FOUND; ota.open = false; return ESP_OK; }
esp_err_t esp_ota_set_boot_partition(const esp_partition_t *p) { return !p ? ESP_ERR_INVALID_ARG : boots(p) ? ESP_OK : ESP_ERR_OTA_VALIDATE_FAILED; }

// ---------- a program from a web server ----------
HTTPUpdate httpUpdate;
t_httpUpdate_return HTTPUpdate::fetch(NetworkClient &client, const String &url, const String &version, int what, HTTPUpdateRequestCB more) {
  HTTPClient http;
  return http.begin(client, url) ? run(http, version, what, more) : HTTP_UPDATE_FAILED;
}
t_httpUpdate_return HTTPUpdate::update(NetworkClient &client, const String &host, uint16_t port, const String &uri, const String &version, HTTPUpdateRequestCB more) {
  HTTPClient http;
  return http.begin(client, host, port, uri) ? run(http, version, U_FLASH, more) : HTTP_UPDATE_FAILED;
}
t_httpUpdate_return HTTPUpdate::run(HTTPClient &http, const String &version, int what, HTTPUpdateRequestCB more) {
  http.useHTTP10(true); http.setTimeout(timeout_); http.setFollowRedirects(follow_); http.setUserAgent("ESP32-http-Update");
  http.addHeader("Cache-Control", "no-cache");
  http.addHeader("x-ESP32-BASE-MAC", WiFi.macAddress()); http.addHeader("x-ESP32-STA-MAC", WiFi.macAddress()); http.addHeader("x-ESP32-AP-MAC", WiFi.softAPmacAddress());
  http.addHeader("x-ESP32-free-space", String(ESP.getFreeSketchSpace())); http.addHeader("x-ESP32-sketch-size", String(ESP.getSketchSize())); http.addHeader("x-ESP32-sketch-md5", ESP.getSketchMD5());
  http.addHeader("x-ESP32-chip-size", String(ESP.getFlashChipSize())); http.addHeader("x-ESP32-sdk-version", ESP.getSdkVersion());
  http.addHeader("x-ESP32-mode", what == U_FLASH ? "sketch" : what == U_SPIFFS ? "spiffs" : what == U_FATFS ? "fatfs" : what == U_LITTLEFS ? "littlefs" : "flashfs");
  if (version.length()) http.addHeader("x-ESP32-version", version);
  if (more) more(&http);
  if (user_.length() && password_.length()) http.setAuthorization(user_.c_str(), password_.c_str());
  if (auth_.length()) http.setAuthorization(auth_.c_str());
  const char *wanted[] = {"x-MD5"};
  http.collectHeaders(wanted, 1);
  const int code = http.GET(), size = http.getSize();
  auto done = [&](t_httpUpdate_return r) { http.end(); return r; };
  if (code <= 0) return done(fail(code));
  if (code == 204 || code == 304) return done(HTTP_UPDATE_NO_UPDATES);
  if (code != 200) return done(fail(code == 404 ? HTTP_UE_SERVER_FILE_NOT_FOUND : code == 403 ? HTTP_UE_SERVER_FORBIDDEN : HTTP_UE_SERVER_WRONG_HTTP_CODE));
  if (size <= 0) return done(fail(HTTP_UE_SERVER_NOT_REPORT_SIZE));
  const String md5 = md5_.length() ? md5_ : http.header("x-MD5");
  if (what == U_FLASH) {
    const uint32_t room = ESP.getFreeSketchSpace();
    if (!room || static_cast<uint32_t>(size) > room) { if (!room) updater_->begin(size); return done(fail(room ? HTTP_UE_TOO_LESS_SPACE : HTTP_UE_NO_PARTITION)); }   // begin() gives the hint
  }
  if (start_) start_();
  NetworkClient *in = http.getStreamPtr();
  delay(100);
  if (what == U_FLASH) {
    for (int i = 0; in && !in->available() && i < timeout_; i++) delay(1);
    if (!in || in->peek() != 0xE9) return done(fail(HTTP_UE_BIN_VERIFY_HEADER_FAILED));
  }
  if (progress_) updater_->onProgress(progress_);
  if (!updater_->begin(size, what, led_, ledOn_)) return done(fail(updater_->getError()));
  if (progress_) progress_(0, size);
  if (md5.length() && !updater_->setMD5(md5.c_str())) return done(fail(HTTP_UE_SERVER_FAULTY_MD5));
  if (updater_->writeStream(*in) != static_cast<size_t>(size)) return done(fail(updater_->getError()));
  if (progress_) progress_(size, size);
  if (!updater_->end()) return done(fail(updater_->getError()));
  http.end();
  if (end_) end_();
  if (restart_ && what == U_FLASH) ESP.restart();
  return HTTP_UPDATE_OK;
}
String HTTPUpdate::getLastErrorString() {
  if (!error_) return String();
  if (error_ > 0) return String("Update error: ") + updater_->errorString();
  if (error_ > -100) return String("HTTP error: ") + HTTPClient::errorToString(error_);
  static const char *const texts[] = {"Not Enough space", "Server Did Not Report Size", "File Not Found (404)", "Forbidden (403)", "Wrong HTTP Code", "Wrong MD5", "Verify Bin Header Failed", "New Binary Does Not Fit Flash Size", "Partition Could Not be Found"};
  return error_ >= -108 ? texts[-100 - error_] : "";
}

// ---------- a page that takes a program ----------
void HTTPUpdateServer::setup(WebServer *server, const String &path, const String &user, const String &password) {
  server_ = server; user_ = user; password_ = password;
  static const char *wanted[] = {"Origin", "Host"};
  server->collectHeaders(wanted, 2);
  server->on(path, HTTP_GET, [this] {
    if (!open() && !server_->authenticate(user_.c_str(), password_.c_str())) return server_->requestAuthentication();
    server_->send(200, "text/html", "<!DOCTYPE html><html lang='en'><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>Update</title><body>"
      "<form method='POST' action='' enctype='multipart/form-data'>Firmware:<br><input type='file' accept='.bin,.bin.gz' name='firmware'> <input type='submit' value='Update Firmware'></form>"
      "<form method='POST' action='' enctype='multipart/form-data'>FileSystem:<br><input type='file' accept='.bin,.bin.gz,.image' name='filesystem'> <input type='submit' value='Update FileSystem'></form></body></html>");
  });
  server->on(path, HTTP_POST, [this] {
    if (!allowed_) return open() ? server_->send(200, "text/html", "Update error: Wrong origin received!") : server_->requestAuthentication();
    if (Update.hasError()) return server_->send(200, "text/html", "Update error: " + error_);
    server_->send(200, "text/html", "<META http-equiv=\"refresh\" content=\"15;URL=/\">Update Success! Rebooting...");
    delay(100);
    server_->client().stop();
    ESP.restart();
  }, [this] { take(); });
}
void HTTPUpdateServer::take() {
  HTTPUpload &file = server_->upload();
  if (file.status == UPLOAD_FILE_START) {
    error_ = "";
    allowed_ = open() || server_->authenticate(user_.c_str(), password_.c_str());
    if (!allowed_) { if (talk_) Serial.println("Unauthenticated Update"); return; }
    const String from = server_->header("Origin"), here = "http://" + server_->header("Host");   // a page of somebody else must not send a program
    if (from != here) { if (talk_) Serial.printf("Wrong origin received! Expected: %s, Received: %s\n", here.c_str(), from.c_str()); allowed_ = false; return; }
    if (talk_) Serial.printf("Update: %s\n", file.filename.c_str());
    if (!(file.name == "filesystem" ? Update.begin(UPDATE_SIZE_UNKNOWN, U_FLASHFS) : Update.begin((ESP.getFreeSketchSpace() - 0x1000) & 0xFFFFF000))) problem();
  } else if (allowed_ && file.status == UPLOAD_FILE_WRITE && !error_.length()) {
    if (talk_) Serial.print(".");
    if (Update.write(file.buf, file.currentSize) != file.currentSize) problem();
  } else if (allowed_ && file.status == UPLOAD_FILE_END && !error_.length()) {
    if (!Update.end(true)) problem(); else if (talk_) Serial.printf("Update Success: %u\nRebooting...\n", static_cast<unsigned>(file.totalSize));
  } else if (allowed_ && file.status == UPLOAD_FILE_ABORTED) {
    Update.end();
    if (talk_) Serial.println("Update was aborted");
  }
}

// ---------- a sketch from the Arduino IDE, or from this page ----------
ArduinoOTAClass ArduinoOTA;
static String sha256(const String &text) { SHA256Builder h; h.begin(); h.add(text); h.calculate(); return h.toString(); }
/** A key from a password: 10000 rounds make it slow to guess (PBKDF2 with HMAC and SHA-256, RFC 8018). */
static String slowKey(const String &password, const String &salt) {
  uint8_t inner[64], outer[64], sum[32], key[32];
  memset(inner, 0x36, 64); memset(outer, 0x5c, 64);
  for (unsigned i = 0; i < password.length() && i < 64; i++) { inner[i] ^= static_cast<uint8_t>(password[i]); outer[i] ^= static_cast<uint8_t>(password[i]); }
  auto hmac = [&](const uint8_t *data, size_t size) {
    SHA256Builder a, b;
    a.begin(); a.add(inner, 64); a.add(data, size); a.calculate(); a.getBytes(sum);
    b.begin(); b.add(outer, 64); b.add(sum, 32); b.calculate(); b.getBytes(sum);
  };
  const string first = string(salt.c_str()) + string("\0\0\0\1", 4);
  hmac(reinterpret_cast<const uint8_t *>(first.data()), first.size());
  memcpy(key, sum, 32);
  for (int round = 1; round < 10000; round++) { hmac(sum, 32); for (int i = 0; i < 32; i++) key[i] ^= sum[i]; }
  return sim::hex(string(reinterpret_cast<char *>(key), 32)).c_str();
}
ArduinoOTAClass &ArduinoOTAClass::setPassword(const char *password) { if (state_ == OTA_IDLE && password) password_ = sha256(password); return *this; }
ArduinoOTAClass &ArduinoOTAClass::setPasswordHash(const char *hash) {
  if (state_ != OTA_IDLE || !hash) return *this;
  const size_t n = strlen(hash);
  if (!HEXBuilder::isHexString(hash, n) || (n != 32 && n != 64)) { sim::hint("setPasswordHash() needs the SHA-256 of the password: 64 letters from 0 to 9 and a to f. For the password itself, use setPassword()."); return *this; }
  if (n == 32) sim::hint("setPasswordHash() got an MD5 with 32 letters. Since version 3.3.1 of the ESP32 package it needs the SHA-256 with 64 letters. Easier: setPassword().");
  password_ = hash;
  return *this;
}
void ArduinoOTAClass::begin() {
  if (on_) return;
  if (!port_) port_ = 3232;
  if (!udp_.begin(port_)) return;
  if (!name_.length()) { String mac = WiFi.macAddress(); mac.replace(":", ""); mac.toLowerCase(); name_ = "esp32-" + mac; }
  if (mdns_) { MDNS.begin(name_.c_str()); MDNS.enableArduino(port_, password_.length() > 0); }
  on_ = true; state_ = OTA_IDLE;
}
void ArduinoOTAClass::end() { on_ = false; udp_.stop(); if (mdns_) MDNS.end(); state_ = OTA_IDLE; }
void ArduinoOTAClass::handle() {
  if (!on_) return;
  if (state_ == OTA_RUNUPDATE) { take(); state_ = OTA_IDLE; }
  if (udp_.parsePacket()) message();
  udp_.clear();
}
void ArduinoOTAClass::answer(const String &text) { udp_.beginPacket(udp_.remoteIP(), udp_.remotePort()); udp_.print(text); udp_.endPacket(); }
/** "command port size md5", and with a password a second one: "200 number answer". */
void ArduinoOTAClass::message() {
  string line;
  for (int c; (c = udp_.read()) > 0 && c != '\n';) line += static_cast<char>(c);
  if (state_ == OTA_IDLE) {
    int command = -1; unsigned port = 0, size = 0; char md5[41] = "";
    if (sscanf(line.c_str(), "%d %u %u %40s", &command, &port, &size, md5) != 4 || (command != U_FLASH && command != U_FLASHFS) || strlen(md5) != 32) return;
    command_ = command; toPort_ = static_cast<uint16_t>(port); size_ = size; md5_ = md5; to_ = udp_.remoteIP();
    if (password_.length()) { nonce_ = sha256(String(micros()) + String(random(1000000))); answer("AUTH " + nonce_); state_ = OTA_WAITAUTH; }
    else { answer("OK"); state_ = OTA_RUNUPDATE; }
    return;
  }
  int command = -1; char number[70] = "", reply[70] = "";
  state_ = OTA_IDLE;
  if (sscanf(line.c_str(), "%d %69s %69s", &command, number, reply) != 3 || command != U_AUTH || strlen(number) != 64 || strlen(reply) != 64) return;
  const String both = nonce_ + ":" + number;
  if (sha256(slowKey(password_, both) + ":" + both) == reply) { answer("OK"); to_ = udp_.remoteIP(); state_ = OTA_RUNUPDATE; }
  else { answer("Authentication Failed"); fail(OTA_AUTH_ERROR); }
}
/** The board fetches the program from the computer. After every piece it says how many bytes it was. */
void ArduinoOTAClass::take() {
  if (!updater_->begin(size_, command_)) return fail(OTA_BEGIN_ERROR);
  updater_->setMD5(md5_.c_str());
  if (start_) start_();
  if (progress_) progress_(0, size_);
  NetworkClient client;
  if (!client.connect(to_, toPort_)) fail(OTA_CONNECT_ERROR);
  uint8_t piece[1460];
  size_t total = 0, last = 0;
  int tries = 0;
  while (!updater_->isFinished() && client.connected()) {
    int waited = 0;
    while (!client.available() && waited < timeout_ && client.connected()) { delay(1); waited++; }
    if (!client.available()) {
      if (!client.connected()) break;
      if (last && tries++ < 3) { client.printf("%u", static_cast<unsigned>(last)); continue; }
      fail(OTA_RECEIVE_ERROR);
      return updater_->abort();
    }
    tries = 0;
    const int n = client.read(piece, min<size_t>(sizeof piece, client.available()));
    if (n <= 0) { delay(1); continue; }
    last = updater_->write(piece, n);
    if (!last) continue;
    client.printf("%u", static_cast<unsigned>(last));
    total += last;
    if (progress_) progress_(total, size_);
  }
  if (updater_->end()) {
    client.print("OK"); client.stop(); delay(10);
    if (end_) end_();
    if (restart_) { delay(100); ESP.restart(); }
    return;
  }
  fail(OTA_END_ERROR);
  updater_->printError(client);
  client.stop(); delay(10);
}
