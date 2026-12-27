// Functions that see every request before the page function does.
#pragma once
#include <functional>
#include <vector>
class WebServer;
class Middleware {
 public:
  typedef std::function<bool(void)> Callback;
  typedef std::function<bool(WebServer &server, Callback next)> Function;
  virtual ~Middleware() {}
  virtual bool run(WebServer &, Callback next) { return next(); }
};
class MiddlewareFunction : public Middleware {
 public:
  MiddlewareFunction(Middleware::Function f) : f_(f) {}
  bool run(WebServer &server, Middleware::Callback next) override { return f_(server, next); }
 private:
  Middleware::Function f_;
};
class MiddlewareChain {
 public:
  ~MiddlewareChain() { for (auto &e : list_) if (e.own) delete e.what; }
  void addMiddleware(Middleware::Function f) { list_.push_back({new MiddlewareFunction(f), true}); }
  void addMiddleware(Middleware *m) { list_.push_back({m, false}); }
  bool removeMiddleware(Middleware *m) { for (auto i = list_.begin(); i != list_.end(); ++i) if (i->what == m) { list_.erase(i); return true; } return false; }
  bool runChain(WebServer &server, Middleware::Callback last) { return step(server, last, 0); }
 private:
  struct Entry { Middleware *what; bool own; };
  std::vector<Entry> list_;
  bool step(WebServer &server, Middleware::Callback last, size_t i) { return i >= list_.size() ? last() : list_[i].what->run(server, [this, &server, last, i] { return step(server, last, i + 1); }); }
};
