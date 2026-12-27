// Web pages from the board. The page of the simulator shows a link to them.
#pragma once
#include <functional>
#include <memory>
#include <vector>
#include "FS.h"
#include "HTTP_Method.h"
#include "Uri.h"
#include "WiFi.h"
#include "detail/RequestHandler.h"

enum HTTPUploadStatus { UPLOAD_FILE_START, UPLOAD_FILE_WRITE, UPLOAD_FILE_END, UPLOAD_FILE_ABORTED };
enum HTTPRawStatus { RAW_START, RAW_WRITE, RAW_END, RAW_ABORTED };
enum HTTPClientStatus { HC_NONE, HC_WAIT_READ, HC_WAIT_CLOSE };
enum HTTPAuthMethod { BASIC_AUTH, DIGEST_AUTH, OTHER_AUTH };
#define HTTP_DOWNLOAD_UNIT_SIZE 1436
#ifndef HTTP_UPLOAD_BUFLEN
#define HTTP_UPLOAD_BUFLEN 1436
#endif
#ifndef HTTP_RAW_BUFLEN
#define HTTP_RAW_BUFLEN 1436
#endif
#define HTTP_MAX_DATA_WAIT 5000
#define HTTP_MAX_POST_WAIT 5000
#define HTTP_MAX_SEND_WAIT 5000
#define HTTP_MAX_CLOSE_WAIT 5000
#define CONTENT_LENGTH_UNKNOWN ((size_t)-1)
#define CONTENT_LENGTH_NOT_SET ((size_t)-2)
struct HTTPUpload { HTTPUploadStatus status; String filename, name, type; size_t totalSize = 0, currentSize = 0; uint8_t buf[HTTP_UPLOAD_BUFLEN]; };
struct HTTPRaw { HTTPRawStatus status; size_t totalSize = 0, currentSize = 0; uint8_t buf[HTTP_RAW_BUFLEN]; void *data = nullptr; };

class WebServer {
 public:
  typedef std::function<void(void)> THandlerFunction;
  typedef std::function<bool(WebServer &server)> FilterFunction;
  typedef std::function<String *(HTTPAuthMethod mode, String userOrRequest, String extra[])> THandlerFunctionAuthCheck;
  typedef std::function<String(fs::FS &fs, const String &name)> ETagFunction;
  const String AuthTypeDigest = "Digest", AuthTypeBasic = "Basic";

  WebServer(int port = 80) : server_(static_cast<uint16_t>(port)) {}
  WebServer(IPAddress, int port = 80) : WebServer(port) {}
  virtual ~WebServer();
  WebServer(const WebServer &) = delete;
  virtual void begin() { server_.begin(); server_.setNoDelay(true); }
  virtual void begin(uint16_t port) { server_.begin(port); server_.setNoDelay(true); }
  virtual void handleClient();
  virtual void close() { server_.end(); waiting_.clear(); }
  void stop() { close(); }

  RequestHandler &on(const Uri &uri, THandlerFunction f) { return on(uri, HTTP_ANY, f); }
  RequestHandler &on(const Uri &uri, HTTPMethod method, THandlerFunction f) { return on(uri, method, f, nullptr); }
  RequestHandler &on(const Uri &uri, HTTPMethod method, THandlerFunction f, THandlerFunction upload);
  bool removeRoute(const char *uri) { return removeRoute(uri, HTTP_ANY); }
  bool removeRoute(const char *uri, HTTPMethod method);
  bool removeRoute(const String &uri) { return removeRoute(uri.c_str()); }
  bool removeRoute(const String &uri, HTTPMethod method) { return removeRoute(uri.c_str(), method); }
  void addHandler(RequestHandler *handler) { if (handler) handlers_.push_back(handler); }
  bool removeHandler(RequestHandler *handler);
  void serveStatic(const char *uri, fs::FS &fs, const char *path, const char *cacheHeader = nullptr);
  void onNotFound(THandlerFunction f) { notFound_ = f; }
  void onFileUpload(THandlerFunction f) { anyUpload_ = f; }
  WebServer &addMiddleware(Middleware *m) { chain_.addMiddleware(m); return *this; }
  WebServer &addMiddleware(Middleware::Function f) { chain_.addMiddleware(f); return *this; }
  WebServer &removeMiddleware(Middleware *m) { chain_.removeMiddleware(m); return *this; }

  // What the visitor sent.
  String uri() const { return uri_; }
  HTTPMethod method() const { return method_; }
  virtual NetworkClient &client() { return client_; }
  HTTPUpload &upload() { return *upload_; }
  HTTPRaw &raw() { return *raw_; }
  String pathArg(unsigned int i) const { return handler_ ? handler_->pathArg(i) : String(); }
  String arg(const String &name) const;
  String arg(int i) const { return i >= 0 && i < args() ? args_[static_cast<size_t>(i)].value : String(); }
  String argName(int i) const { return i >= 0 && i < args() ? args_[static_cast<size_t>(i)].name : String(); }
  int args() const { return static_cast<int>(args_.size()); }
  bool hasArg(const String &name) const;
  void collectHeaders(const char *names[], const size_t count);
  template <typename... T> void collectHeaders(const char *first, T... more) { const char *names[] = {first, more...}; collectHeaders(names, sizeof...(more) + 1); }
  void collectAllHeaders() { allHeaders_ = true; }
  String header(const String &name) const;
  String header(int i) const { return i >= 0 && i < headers() ? headers_[static_cast<size_t>(i)].value : String(); }
  String headerName(int i) const { return i >= 0 && i < headers() ? headers_[static_cast<size_t>(i)].name : String(); }
  int headers() const { return static_cast<int>(headers_.size()); }
  bool hasHeader(const String &name) const;
  int clientContentLength() const { return static_cast<int>(length_); }
  const String version() const { return minor_ ? "HTTP/1.1" : "HTTP/1.0"; }
  String hostHeader() const { return host_; }

  // Passwords.
  bool authenticate(const char *user, const char *password);
  bool authenticate(THandlerFunctionAuthCheck f);
  bool authenticateBasicSHA1(const char *user, const char *sha1AsBase64orHex);
  void requestAuthentication(HTTPAuthMethod mode = BASIC_AUTH, const char *realm = nullptr, const String &message = String());

  // The answer.
  void send(int code, const char *type = nullptr, const String &content = String()) { answer(code, type, content.c_str(), content.length()); }
  void send(int code, char *type, const String &content) { send(code, static_cast<const char *>(type), content); }
  void send(int code, const String &type, const String &content) { send(code, type.c_str(), content); }
  void send(int code, const char *type, const char *content) { answer(code, type, content, content ? strlen(content) : 0); }
  void send(int code, const char *type, const uint8_t *data, size_t size) { answer(code, type, reinterpret_cast<const char *>(data), size); }
  void send_P(int code, const char *type, const char *content) { send(code, type, content); }
  void send_P(int code, const char *type, const char *content, size_t size) { answer(code, type, content, size); }
  void sendHeader(const String &name, const String &value, bool first = false);
  void setContentLength(const size_t length) { contentLength_ = length; }
  void sendContent(const String &content) { sendContent(content.c_str(), content.length()); }
  void sendContent(const char *content, size_t size);
  void sendContent_P(const char *content) { sendContent(content, strlen(content)); }
  void sendContent_P(const char *content, size_t size) { sendContent(content, size); }
  void chunkResponseBegin(const char *type = "text/plain") { setContentLength(CONTENT_LENGTH_UNKNOWN); send(200, type, ""); }
  void chunkWrite(const char *data, size_t size) { if (size) sendContent(data, size); }
  void chunkResponseEnd() { sendContent("", 0); }
  template <typename T> size_t streamFile(T &file, const String &type, const int code = 200) { startFile(file.size(), file.name(), type, code); return method_ == HTTP_HEAD ? 0 : client_.write(static_cast<Stream &>(file)); }
  int responseCode() const { return code_; }
  int responseHeaders() const { return static_cast<int>(sent_.size()); }
  const String &responseHeader(String name) const;
  const String &responseHeader(int i) const { return i >= 0 && i < responseHeaders() ? sent_[static_cast<size_t>(i)].value : none(); }
  const String &responseHeaderName(int i) const { return i >= 0 && i < responseHeaders() ? sent_[static_cast<size_t>(i)].name : none(); }
  bool hasResponseHeader(const String &name) const;
  void enableDelay(bool on) { delay_ = on; }
  void enableCORS(bool on = true) { cors_ = on; }
  void enableCrossOrigin(bool on = true) { cors_ = on; }
  void enableETag(bool on, ETagFunction f = nullptr) { _eTagEnabled = on; _eTagFunction = f; }
  static String urlDecode(const String &text);
  static String responseCodeToString(int code);
  bool _eTagEnabled = false;
  ETagFunction _eTagFunction = nullptr;

 private:
  struct Pair { String name, value; };
  struct Visitor { NetworkClient client; uint32_t since; };
  NetworkServer server_;
  std::vector<Visitor> waiting_;
  std::vector<RequestHandler *> handlers_;
  MiddlewareChain chain_;
  THandlerFunction notFound_, anyUpload_;
  bool delay_ = true, cors_ = false, allHeaders_ = false;
  std::vector<String> wantedHeaders_;
  // the present request
  NetworkClient client_;
  HTTPMethod method_ = HTTP_GET;
  String uri_, host_;
  int minor_ = 1;
  size_t length_ = 0;
  std::vector<Pair> args_, headers_, always_;
  RequestHandler *handler_ = nullptr;
  std::unique_ptr<HTTPUpload> upload_;
  std::unique_ptr<HTTPRaw> raw_;
  String nonce_, opaque_, realm_;
  // the present answer
  std::vector<Pair> extra_, sent_;
  size_t contentLength_ = CONTENT_LENGTH_NOT_SET;
  bool chunked_ = false;
  int code_ = 0;

  static const String &none() { static const String n; return n; }
  void serve();
  bool readRequest();
  bool readForm(const String &boundary);
  bool readRaw();
  bool refuse(int code, const char *text);
  void readArguments(const String &text);
  void giveUpload(HTTPUploadStatus status);
  bool find();
  void answer(int code, const char *type, const char *content, size_t size);
  void startFile(size_t size, const String &name, const String &type, int code);
  String authorization() const;
};
#include "Middlewares.h"
