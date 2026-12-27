// The class behind server.on() and server.serveStatic(). A sketch can write its own ones.
#pragma once
#include <functional>
#include <memory>
#include <vector>
#include "../HTTP_Method.h"
#include "../WString.h"
#include "../middleware/Middleware.h"
class WebServer;
class RequestHandler {
 public:
  virtual ~RequestHandler() {}
  virtual bool canHandle(HTTPMethod, const String &) { return false; }
  virtual bool canUpload(const String &) { return false; }
  virtual bool canRaw(const String &) { return false; }
  virtual bool canHandle(WebServer &, HTTPMethod method, const String &uri) { return canHandle(method, uri); }
  virtual bool canUpload(WebServer &, const String &uri) { return canUpload(uri); }
  virtual bool canRaw(WebServer &, const String &uri) { return canRaw(uri); }
  virtual bool handle(WebServer &, HTTPMethod, const String &) { return false; }
  virtual void upload(WebServer &, const String &, struct HTTPUpload &) {}
  virtual void raw(WebServer &, const String &, struct HTTPRaw &) {}
  virtual RequestHandler &setFilter(std::function<bool(WebServer &)>) { return *this; }
  RequestHandler &addMiddleware(Middleware *m) { chain().addMiddleware(m); return *this; }
  RequestHandler &addMiddleware(Middleware::Function f) { chain().addMiddleware(f); return *this; }
  RequestHandler &removeMiddleware(Middleware *m) { chain().removeMiddleware(m); return *this; }
  bool process(WebServer &server, HTTPMethod method, String uri) { return chain_ ? chain_->runChain(server, [&, method, uri] { return handle(server, method, uri); }) : handle(server, method, uri); }
  const String &pathArg(unsigned int i) { static const String none; return i < pathArgs.size() ? pathArgs[i] : none; }
 protected:
  std::vector<String> pathArgs;
 private:
  std::shared_ptr<MiddlewareChain> chain_;
  MiddlewareChain &chain() { if (!chain_) chain_ = std::make_shared<MiddlewareChain>(); return *chain_; }
};
