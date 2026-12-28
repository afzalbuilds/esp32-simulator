// A new program from a web server. The board asks for it, writes it, and starts again.
#pragma once
#include "HTTPClient.h"
#include "Update.h"
#define HTTP_UE_TOO_LESS_SPACE (-100)
#define HTTP_UE_SERVER_NOT_REPORT_SIZE (-101)
#define HTTP_UE_SERVER_FILE_NOT_FOUND (-102)
#define HTTP_UE_SERVER_FORBIDDEN (-103)
#define HTTP_UE_SERVER_WRONG_HTTP_CODE (-104)
#define HTTP_UE_SERVER_FAULTY_MD5 (-105)
#define HTTP_UE_BIN_VERIFY_HEADER_FAILED (-106)
#define HTTP_UE_BIN_FOR_WRONG_FLASH (-107)
#define HTTP_UE_NO_PARTITION (-108)
enum HTTPUpdateResult { HTTP_UPDATE_FAILED, HTTP_UPDATE_NO_UPDATES, HTTP_UPDATE_OK };
typedef HTTPUpdateResult t_httpUpdate_return;
using HTTPUpdateStartCB = std::function<void()>;
using HTTPUpdateRequestCB = std::function<void(HTTPClient *)>;
using HTTPUpdateEndCB = std::function<void()>;
using HTTPUpdateErrorCB = std::function<void(int)>;
using HTTPUpdateProgressCB = std::function<void(int, int)>;
class HTTPUpdate {
 public:
  HTTPUpdate(UpdateClass *updater = &Update) : HTTPUpdate(8000, updater) {}
  HTTPUpdate(int timeout, UpdateClass *updater = &Update) : timeout_(timeout), updater_(updater) {}
  void rebootOnUpdate(bool on) { restart_ = on; }
  void setFollowRedirects(followRedirects_t follow) { follow_ = follow; }
  void setLedPin(int pin = -1, uint8_t on = HIGH) { led_ = pin; ledOn_ = on; }
  void setMD5sum(const String &md5) { md5_ = md5; }
  void setAuthorization(const String &user, const String &password) { user_ = user; password_ = password; }
  void setAuthorization(const String &auth) { auth_ = auth; }
  void setUpdaterInstance(UpdateClass *updater) { updater_ = updater; }
  t_httpUpdate_return update(NetworkClient &client, const String &url, const String &version = "", HTTPUpdateRequestCB more = nullptr) { return fetch(client, url, version, U_FLASH, more); }
  t_httpUpdate_return update(NetworkClient &client, const String &host, uint16_t port, const String &uri = "/", const String &version = "", HTTPUpdateRequestCB more = nullptr);
  t_httpUpdate_return update(HTTPClient &http, const String &version = "", HTTPUpdateRequestCB more = nullptr) { return run(http, version, U_FLASH, more); }
  t_httpUpdate_return updateFs(NetworkClient &client, const String &url, const String &version = "", HTTPUpdateRequestCB more = nullptr) { return fetch(client, url, version, U_FLASHFS, more); }
  t_httpUpdate_return updateSpiffs(NetworkClient &client, const String &url, const String &version = "", HTTPUpdateRequestCB more = nullptr) { return fetch(client, url, version, U_SPIFFS, more); }
  t_httpUpdate_return updateFatfs(NetworkClient &client, const String &url, const String &version = "", HTTPUpdateRequestCB more = nullptr) { return fetch(client, url, version, U_FATFS, more); }
  t_httpUpdate_return updateLittlefs(NetworkClient &client, const String &url, const String &version = "", HTTPUpdateRequestCB more = nullptr) { return fetch(client, url, version, U_LITTLEFS, more); }
  t_httpUpdate_return updateFs(HTTPClient &http, const String &version = "", HTTPUpdateRequestCB more = nullptr) { return run(http, version, U_FLASHFS, more); }
  t_httpUpdate_return updateSpiffs(HTTPClient &http, const String &version = "", HTTPUpdateRequestCB more = nullptr) { return run(http, version, U_SPIFFS, more); }
  t_httpUpdate_return updateFatfs(HTTPClient &http, const String &version = "", HTTPUpdateRequestCB more = nullptr) { return run(http, version, U_FATFS, more); }
  t_httpUpdate_return updateLittlefs(HTTPClient &http, const String &version = "", HTTPUpdateRequestCB more = nullptr) { return run(http, version, U_LITTLEFS, more); }
  void onStart(HTTPUpdateStartCB fn) { start_ = fn; }
  void onEnd(HTTPUpdateEndCB fn) { end_ = fn; }
  void onError(HTTPUpdateErrorCB fn) { problem_ = fn; }
  void onProgress(HTTPUpdateProgressCB fn) { progress_ = fn; }
  int getLastError() { return error_; }
  String getLastErrorString();

 private:
  t_httpUpdate_return fetch(NetworkClient &client, const String &url, const String &version, int what, HTTPUpdateRequestCB more);
  t_httpUpdate_return run(HTTPClient &http, const String &version, int what, HTTPUpdateRequestCB more);
  t_httpUpdate_return fail(int error) { error_ = error; return HTTP_UPDATE_FAILED; }
  int timeout_, error_ = 0, led_ = -1;
  UpdateClass *updater_;
  followRedirects_t follow_ = HTTPC_DISABLE_FOLLOW_REDIRECTS;
  bool restart_ = true;
  uint8_t ledOn_ = HIGH;
  String md5_, user_, password_, auth_;
  HTTPUpdateStartCB start_;
  HTTPUpdateEndCB end_;
  HTTPUpdateErrorCB problem_;
  HTTPUpdateProgressCB progress_;
};
extern HTTPUpdate httpUpdate;
