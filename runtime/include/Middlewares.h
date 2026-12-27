#pragma once
#include "WebServer.h"
/** Writes every request and its answer, for example to Serial. */
class LoggingMiddleware : public Middleware {
 public:
  void setOutput(Print &out) { out_ = &out; }
  bool run(WebServer &server, Middleware::Callback next) override;
 private:
  Print *out_ = nullptr;
};
/** Pages from other addresses may use this server. */
class CorsMiddleware : public Middleware {
 public:
  CorsMiddleware &setOrigin(const char *v) { origin_ = v; return *this; }
  CorsMiddleware &setMethods(const char *v) { methods_ = v; return *this; }
  CorsMiddleware &setHeaders(const char *v) { headers_ = v; return *this; }
  CorsMiddleware &setAllowCredentials(bool v) { credentials_ = v; return *this; }
  CorsMiddleware &setMaxAge(uint32_t seconds) { age_ = seconds; return *this; }
  void addCORSHeaders(WebServer &server);
  bool run(WebServer &server, Middleware::Callback next) override;
 private:
  String origin_ = "*", methods_ = "*", headers_ = "*";
  bool credentials_ = true;
  uint32_t age_ = 86400;
};
/** Asks for a name and a password. */
class AuthenticationMiddleware : public Middleware {
 public:
  AuthenticationMiddleware &setUsername(const char *v) { user_ = v; return *this; }
  AuthenticationMiddleware &setPassword(const char *v) { password_ = v; isHash_ = false; return *this; }
  AuthenticationMiddleware &setPasswordHash(const char *v) { password_ = v; isHash_ = true; return *this; }
  AuthenticationMiddleware &setCallback(WebServer::THandlerFunctionAuthCheck f) { f_ = f; return *this; }
  AuthenticationMiddleware &setRealm(const char *v) { realm_ = v; return *this; }
  AuthenticationMiddleware &setAuthMethod(HTTPAuthMethod v) { method_ = v; return *this; }
  AuthenticationMiddleware &setAuthFailureMessage(const char *v) { message_ = v; return *this; }
  bool isAllowed(WebServer &server) const { return f_ ? server.authenticate(f_) : isHash_ ? server.authenticateBasicSHA1(user_.c_str(), password_.c_str()) : server.authenticate(user_.c_str(), password_.c_str()); }
  bool run(WebServer &server, Middleware::Callback next) override;
 private:
  String user_, password_, realm_, message_;
  bool isHash_ = false;
  HTTPAuthMethod method_ = BASIC_AUTH;
  WebServer::THandlerFunctionAuthCheck f_;
};
