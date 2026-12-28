// A page of the board, usually at /update, that takes a new program.
#pragma once
#include "StreamString.h"
#include "Update.h"
#include "WebServer.h"
class HTTPUpdateServer {
 public:
  HTTPUpdateServer(bool talk = false) : talk_(talk) {}
  void setup(WebServer *server) { setup(server, String(), String()); }
  void setup(WebServer *server, const String &path) { setup(server, path, String(), String()); }
  void setup(WebServer *server, const String &user, const String &password) { setup(server, "/update", user, password); }
  void setup(WebServer *server, const String &path, const String &user, const String &password);
  void updateCredentials(const String &user, const String &password) { user_ = user; password_ = password; }

 private:
  bool open() { return !user_.length() || !password_.length(); }
  void problem() { StreamString s; Update.printError(s); s.trim(); error_ = s; if (talk_) Serial.println(s); }
  void take();
  bool talk_, allowed_ = false;
  WebServer *server_ = nullptr;
  String user_, password_, error_;
};
