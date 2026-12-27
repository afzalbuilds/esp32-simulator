// The web server class. Written from the HTTP standard (RFC 9112), RFC 7578 (forms with files) and RFC 7616 (passwords).
#include "../include/WebServer.h"
#include "../include/HTTPClient.h"
#include "../include/MD5Builder.h"
#include "../include/SHA1Builder.h"
#include "../include/base64.h"
#include "../include/mbedtls/base64.h"
#include "../include/uri/UriBraces.h"
#include "../include/uri/UriGlob.h"
#include "sim.h"

using sim::hint;

static const char *const kMethods[] = {"DELETE", "GET", "HEAD", "POST", "PUT", "CONNECT", "OPTIONS", "TRACE", "COPY", "LOCK", "MKCOL", "MOVE", "PROPFIND", "PROPPATCH", "SEARCH", "UNLOCK",
  "BIND", "REBIND", "UNBIND", "ACL", "REPORT", "MKACTIVITY", "CHECKOUT", "MERGE", "M-SEARCH", "NOTIFY", "SUBSCRIBE", "UNSUBSCRIBE", "PATCH", "PURGE"};
const char *http_method_str(HTTPMethod m) { return m >= 0 && m < static_cast<int>(sizeof kMethods / sizeof *kMethods) ? kMethods[m] : "ANY"; }

// ---------- which function answers ----------
bool UriBraces::canHandle(const String &uri, std::vector<String> &found) {
  unsigned a = 0, b = 0;
  size_t n = 0;
  while (a < _uri.length()) {
    if (_uri.startsWith("{}", a)) {
      a += 2;
      int end = a < _uri.length() ? uri.indexOf(_uri[a], b) : static_cast<int>(uri.length());   // up to the letter that follows
      if (end < 0) return false;
      String part = uri.substring(b, static_cast<unsigned>(end));
      if (part.indexOf('/') >= 0) return false;
      if (n < found.size()) found[n++] = part;
      b = static_cast<unsigned>(end);
    } else if (b >= uri.length() || _uri[a++] != uri[b++]) return false;
  }
  return b == uri.length();
}
static bool glob(const char *p, const char *t) {
  for (; *p && *p != '*'; p++, t++) if (!*t || (*p != '?' && *p != *t)) return false;
  if (!*p) return !*t;
  do if (glob(p + 1, t)) return true; while (*t++);
  return false;
}
bool UriGlob::canHandle(const String &uri, std::vector<String> &) { return glob(_uri.c_str(), uri.c_str()); }

class FunctionHandler : public RequestHandler {
 public:
  FunctionHandler(const Uri &uri, HTTPMethod method, WebServer::THandlerFunction f, WebServer::THandlerFunction upload) : uri_(uri.clone()), method_(method), f_(f), upload_(upload) { uri_->initPathArgs(pathArgs); }
  bool canHandle(WebServer &server, HTTPMethod method, const String &uri) override { return (method_ == HTTP_ANY || method_ == method) && uri_->canHandle(uri, pathArgs) && (!filter_ || filter_(server)); }
  bool canUpload(WebServer &, const String &) override { return upload_ != nullptr; }
  bool canRaw(WebServer &, const String &) override { return upload_ != nullptr && method_ != HTTP_GET; }
  bool handle(WebServer &, HTTPMethod, const String &) override { if (f_) f_(); return true; }
  void upload(WebServer &, const String &, HTTPUpload &) override { if (upload_) upload_(); }
  void raw(WebServer &, const String &, HTTPRaw &) override { if (upload_) upload_(); }
  RequestHandler &setFilter(std::function<bool(WebServer &)> f) override { filter_ = f; return *this; }
  std::unique_ptr<Uri> uri_;
  HTTPMethod method_;
 private:
  WebServer::THandlerFunction f_, upload_;
  WebServer::FilterFunction filter_;
};

static String typeOf(const String &path) {
  static const char *const types[][2] = {{".html", "text/html"}, {".htm", "text/html"}, {".css", "text/css"}, {".txt", "text/plain"}, {".js", "application/javascript"}, {".json", "application/json"}, {".csv", "text/csv"},
    {".png", "image/png"}, {".gif", "image/gif"}, {".jpg", "image/jpeg"}, {".jpeg", "image/jpeg"}, {".ico", "image/x-icon"}, {".svg", "image/svg+xml"}, {".webp", "image/webp"}, {".ttf", "font/ttf"}, {".otf", "font/otf"},
    {".woff", "font/woff"}, {".woff2", "font/woff2"}, {".xml", "text/xml"}, {".pdf", "application/pdf"}, {".zip", "application/zip"}, {".gz", "application/x-gzip"}, {".mp3", "audio/mpeg"}, {".wav", "audio/wav"}};
  for (auto &t : types) if (path.endsWith(t[0])) return t[1];
  return "application/octet-stream";
}
class StaticHandler : public RequestHandler {
 public:
  StaticHandler(fs::FS &fs, const char *path, const char *uri, const char *cache) : uri_(uri), fs_(fs), path_(path), cache_(cache) {
    File f = fs_.open(path);
    single_ = f && !f.isDirectory();
  }
  bool canHandle(WebServer &server, HTTPMethod method, const String &uri) override { return (method == HTTP_GET || method == HTTP_HEAD) && (single_ ? uri == uri_ : uri.startsWith(uri_)) && (!filter_ || filter_(server)); }
  RequestHandler &setFilter(std::function<bool(WebServer &)> f) override { filter_ = f; return *this; }
  bool handle(WebServer &server, HTTPMethod, const String &uri) override {
    String path = path_;
    if (!single_) {
      path += WebServer::urlDecode(uri.substring(uri_.length()));
      if (path.endsWith("/")) path += fs_.exists(path + "index.htm") ? "index.htm" : "index.html";
    }
    String type = typeOf(path);
    if (!path.endsWith(".gz") && !fs_.exists(path) && fs_.exists(path + ".gz")) path += ".gz";
    File f = fs_.open(path);
    if (!f || f.isDirectory()) return false;
    if (server._eTagEnabled) {
      String tag;
      if (server._eTagFunction) tag = server._eTagFunction(fs_, path);
      else { MD5Builder md5; md5.begin(); md5.addStream(f, f.size()); md5.calculate(); uint8_t sum[16]; md5.getBytes(sum); tag = "\"" + base64::encode(sum, 16) + "\""; f.seek(0); }
      if (server.header("If-None-Match") == tag) { server.send(304); return true; }
      server.sendHeader("ETag", tag);
    }
    if (cache_.length()) server.sendHeader("Cache-Control", cache_);
    server.streamFile(f, type);
    return true;
  }
  String uri_;
 private:
  fs::FS &fs_;
  String path_, cache_;
  bool single_;
  WebServer::FilterFunction filter_;
};

WebServer::~WebServer() { close(); for (auto h : handlers_) delete h; }
RequestHandler &WebServer::on(const Uri &uri, HTTPMethod method, THandlerFunction f, THandlerFunction upload) { handlers_.push_back(new FunctionHandler(uri, method, f, upload)); return *handlers_.back(); }
void WebServer::serveStatic(const char *uri, fs::FS &fs, const char *path, const char *cache) { handlers_.push_back(new StaticHandler(fs, path, uri, cache)); }
bool WebServer::removeHandler(RequestHandler *handler) { for (auto i = handlers_.begin(); i != handlers_.end(); ++i) if (*i == handler) { delete *i; handlers_.erase(i); handler_ = nullptr; return true; } return false; }
bool WebServer::removeRoute(const char *uri, HTTPMethod method) {
  bool any = false;
  for (size_t i = 0; i < handlers_.size();) {
    auto *f = dynamic_cast<FunctionHandler *>(handlers_[i]);
    std::vector<String> parts;
    if (f && f->method_ == method && f->uri_->canHandle(uri, parts)) { removeHandler(f); any = true; } else i++;
  }
  return any;
}

// ---------- the request ----------
void WebServer::handleClient() {
  while (waiting_.size() < 6 && server_.hasClient()) { NetworkClient c = server_.accept(); if (c) waiting_.push_back({c, millis()}); }
  for (size_t i = 0; i < waiting_.size();) {   // a browser likes to open connections that it does not use
    Visitor &v = waiting_[i];
    if (v.client.available()) { client_ = v.client; waiting_.erase(waiting_.begin() + static_cast<long>(i)); serve(); return; }
    if (!v.client.connected() || millis() - v.since > HTTP_MAX_DATA_WAIT) waiting_.erase(waiting_.begin() + static_cast<long>(i)); else i++;
  }
  if (delay_) delay(1);
}
void WebServer::serve() {
  args_.clear(); headers_.clear(); always_.clear(); extra_.clear(); sent_.clear();
  handler_ = nullptr; upload_.reset(); raw_.reset();
  contentLength_ = CONTENT_LENGTH_NOT_SET; chunked_ = false; code_ = 0; length_ = 0; host_.clear();
  if (readRequest()) {
    chain_.runChain(*this, [this] {
      if (handler_ && handler_->process(*this, method_, uri_)) return true;
      if (notFound_) notFound_(); else send(404, "text/html", "Not found: " + uri_);
      return true;
    });
    if (chunked_) sendContent("", 0);
  }
  client_ = NetworkClient();   // the connection ends here, but a sketch that made a copy of it can go on sending
  upload_.reset(); raw_.reset();
}
static bool line(NetworkClient &c, String &out) {   // without the end of the line
  std::string t;
  for (uint32_t start = millis(); t.size() < 8192;) {
    int b = c.read();
    if (b < 0) { if (!c.connected() || millis() - start > HTTP_MAX_DATA_WAIT) return false; delay(1); continue; }
    if (b == '\n') { if (!t.empty() && t.back() == '\r') t.pop_back(); out = String(t); return true; }
    t += static_cast<char>(b);
  }
  return false;
}
bool WebServer::refuse(int code, const char *text) { send(code, "text/plain", text); return false; }
bool WebServer::find() { handler_ = nullptr; for (auto h : handlers_) if (h->canHandle(*this, method_, uri_)) { handler_ = h; return true; } return false; }
bool WebServer::readRequest() {
  String first, l;
  if (!line(client_, first)) return false;
  int a = first.indexOf(' '), b = first.indexOf(' ', static_cast<unsigned>(a + 1));
  if (a < 1 || b < 0) return refuse(400, "Bad request");
  String word = first.substring(0, static_cast<unsigned>(a)), url = first.substring(static_cast<unsigned>(a + 1), static_cast<unsigned>(b));
  int m = -1;
  for (int i = 0; i < static_cast<int>(sizeof kMethods / sizeof *kMethods); i++) if (word == kMethods[i]) m = i;
  if (m < 0) return refuse(501, "Unknown method");
  method_ = static_cast<HTTPMethod>(m);
  minor_ = first.endsWith("1.0") ? 0 : 1;
  int q = url.indexOf('?');
  uri_ = q < 0 ? url : url.substring(0, static_cast<unsigned>(q));
  String query = q < 0 ? String() : url.substring(static_cast<unsigned>(q + 1)), type;
  for (;;) {
    if (!line(client_, l)) return false;
    if (!l.length()) break;
    int colon = l.indexOf(':');
    if (colon < 0) continue;
    String name = l.substring(0, static_cast<unsigned>(colon)), value = l.substring(static_cast<unsigned>(colon + 1));
    value.trim();
    bool wanted = allHeaders_;
    for (auto &w : wantedHeaders_) if (w.equalsIgnoreCase(name)) wanted = true;
    if (wanted) headers_.push_back({name, value});
    if (name.equalsIgnoreCase("Authorization") || name.equalsIgnoreCase("If-None-Match")) always_.push_back({name, value});
    if (name.equalsIgnoreCase("Host")) host_ = value;
    if (name.equalsIgnoreCase("Content-Length")) length_ = static_cast<size_t>(max(0L, value.toInt()));
    if (name.equalsIgnoreCase("Content-Type")) type = value;
  }
  readArguments(query);
  find();
  if (!length_) return true;
  String small = type;
  small.toLowerCase();
  if (small.startsWith("multipart/form-data")) {
    int at = small.indexOf("boundary=");
    if (at < 0) return refuse(400, "The form has no boundary");
    String boundary = type.substring(static_cast<unsigned>(at + 9));
    if (int end = boundary.indexOf(';'); end >= 0) boundary = boundary.substring(0, static_cast<unsigned>(end));
    boundary.replace("\"", "");
    return readForm(boundary);
  }
  bool form = small.startsWith("application/x-www-form-urlencoded");
  if (!form && handler_ && handler_->canRaw(*this, uri_)) return readRaw();
  if (length_ > 200000) { hint("The web server got %u bytes at once. The memory of the ESP32 is too small for that.", static_cast<unsigned>(length_)); return refuse(413, "Too big for the memory of the ESP32"); }
  std::string body(length_, '\0');
  size_t have = 0;
  for (uint32_t start = millis(); have < length_;) {
    int n = client_.read(reinterpret_cast<uint8_t *>(&body[have]), length_ - have);
    if (n > 0) { have += static_cast<size_t>(n); start = millis(); continue; }
    if (!client_.connected() || millis() - start > HTTP_MAX_POST_WAIT) return false;
    delay(1);
  }
  if (form) readArguments(String(body)); else args_.push_back({"plain", String(body)});
  return true;
}
void WebServer::readArguments(const String &text) {
  for (unsigned at = 0; at < text.length();) {
    int end = text.indexOf('&', at);
    unsigned stop = end < 0 ? text.length() : static_cast<unsigned>(end);
    String part = text.substring(at, stop);
    int equals = part.indexOf('=');
    if (part.length()) args_.push_back({urlDecode(equals < 0 ? part : part.substring(0, static_cast<unsigned>(equals))), equals < 0 ? String() : urlDecode(part.substring(static_cast<unsigned>(equals + 1)))});
    at = stop + 1;
  }
}
void WebServer::giveUpload(HTTPUploadStatus status) {
  upload_->status = status;
  if (handler_ && handler_->canUpload(*this, uri_)) handler_->upload(*this, uri_, *upload_); else if (anyUpload_) anyUpload_();
}
/** A form with files (multipart/form-data). Files go to the upload function in pieces of 1436 bytes. */
bool WebServer::readForm(const String &boundary) {
  size_t left = length_, at = 0, have = 0;
  uint8_t buffer[1436];
  auto next = [&]() -> int {
    if (at < have) return buffer[at++];
    if (!left) return -1;
    for (uint32_t start = millis();;) {
      int n = client_.read(buffer, min(left, sizeof buffer));
      if (n > 0) { have = static_cast<size_t>(n); left -= have; at = 1; return buffer[0]; }
      if (!client_.connected() || millis() - start > HTTP_MAX_POST_WAIT) return -1;
      delay(1);
    }
  };
  auto nextLine = [&](std::string &out) { out.clear(); for (int b; (b = next()) >= 0;) { if (b == '\n') { if (!out.empty() && out.back() == '\r') out.pop_back(); return true; } if (out.size() < 4096) out += static_cast<char>(b); } return false; };
  auto field = [](const std::string &l, const char *name) -> String {   // name="text"
    std::string key = std::string(name) + "=\"";
    for (size_t p = l.find(key); p != std::string::npos; p = l.find(key, p + 1)) if (p && (l[p - 1] == ' ' || l[p - 1] == ';')) { size_t from = p + key.size(), to = l.find('"', from); return String(l.substr(from, to == std::string::npos ? to : to - from)); }
    return String();
  };
  std::string l, end = std::string("\r\n--") + boundary.c_str();
  do if (!nextLine(l)) return refuse(400, "The form is not complete"); while (l != end.substr(2));
  for (;;) {
    String name, file, type = "text/plain";
    bool isFile = false;
    while (nextLine(l) && !l.empty()) {
      String low(l);
      low.toLowerCase();
      if (low.startsWith("content-disposition:")) { name = field(l, "name"); isFile = low.indexOf("filename=") > 0; file = field(l, "filename"); }
      if (low.startsWith("content-type:")) { type = String(l.substr(13)); type.trim(); }
    }
    if (isFile) { upload_.reset(new HTTPUpload()); upload_->name = name; upload_->filename = file; upload_->type = type; giveUpload(UPLOAD_FILE_START); }
    std::string value;
    auto out = [&](char c) {
      if (!isFile) { if (value.size() < 200000) value += c; return; }
      upload_->buf[upload_->currentSize++] = static_cast<uint8_t>(c);
      if (upload_->currentSize == HTTP_UPLOAD_BUFLEN) { giveUpload(UPLOAD_FILE_WRITE); upload_->totalSize += upload_->currentSize; upload_->currentSize = 0; }
    };
    for (size_t same = 0; same < end.size();) {   // the data ends at a line with the boundary
      int b = next();
      if (b < 0) { if (isFile) giveUpload(UPLOAD_FILE_ABORTED); return false; }
      if (static_cast<char>(b) == end[same]) { same++; continue; }
      for (size_t i = 0; i < same; i++) out(end[i]);
      same = b == '\r';
      if (!same) out(static_cast<char>(b));
    }
    if (isFile) {
      if (upload_->currentSize) { giveUpload(UPLOAD_FILE_WRITE); upload_->totalSize += upload_->currentSize; upload_->currentSize = 0; }
      giveUpload(UPLOAD_FILE_END);
    } else args_.push_back({name, String(value)});
    int a = next(), b = next();
    if (a == '-' && b == '-') break;
    if (a != '\r' || b != '\n') return refuse(400, "The form is not complete");
  }
  while (next() >= 0) {}
  return true;
}
bool WebServer::readRaw() {
  raw_.reset(new HTTPRaw());
  auto give = [this](HTTPRawStatus s) { raw_->status = s; handler_->raw(*this, uri_, *raw_); };
  give(RAW_START);
  for (uint32_t start = millis(); raw_->totalSize < length_;) {
    int n = client_.read(raw_->buf, min<size_t>(HTTP_RAW_BUFLEN, length_ - raw_->totalSize));
    if (n > 0) { raw_->currentSize = static_cast<size_t>(n); raw_->totalSize += raw_->currentSize; give(RAW_WRITE); start = millis(); continue; }
    if (!client_.connected() || millis() - start > HTTP_MAX_POST_WAIT) { give(RAW_ABORTED); return false; }
    delay(1);
  }
  raw_->currentSize = 0;
  give(RAW_END);
  return true;
}
String WebServer::arg(const String &name) const { for (auto &a : args_) if (a.name == name) return a.value; return String(); }
bool WebServer::hasArg(const String &name) const { for (auto &a : args_) if (a.name == name) return true; return false; }
void WebServer::collectHeaders(const char *names[], const size_t count) { wantedHeaders_.clear(); for (size_t i = 0; i < count; i++) wantedHeaders_.push_back(names[i]); }
String WebServer::header(const String &name) const {
  for (auto *list : {&headers_, &always_}) for (auto &h : *list) if (h.name.equalsIgnoreCase(name)) return h.value;
  bool known = allHeaders_ || name.equalsIgnoreCase("Authorization") || name.equalsIgnoreCase("If-None-Match");
  for (auto &w : wantedHeaders_) if (w.equalsIgnoreCase(name)) known = true;
  if (!known) hint("server.header(\"%s\") is empty: the web server keeps only the headers that you name before in server.collectHeaders().", name.c_str());
  return String();
}
bool WebServer::hasHeader(const String &name) const { for (auto *list : {&headers_, &always_}) for (auto &h : *list) if (h.name.equalsIgnoreCase(name)) return true; return false; }
String WebServer::urlDecode(const String &text) {
  std::string out;
  for (unsigned i = 0; i < text.length(); i++) {
    char c = text[i];
    if (c == '+') out += ' ';
    else if (c == '%' && i + 2 < text.length() && isxdigit(text[i + 1]) && isxdigit(text[i + 2])) { char two[3] = {text[i + 1], text[i + 2], 0}; out += static_cast<char>(strtol(two, nullptr, 16)); i += 2; }
    else out += c;
  }
  return String(out);
}

// ---------- the answer ----------
void WebServer::sendHeader(const String &name, const String &value, bool first) { if (first) extra_.insert(extra_.begin(), {name, value}); else extra_.push_back({name, value}); }
void WebServer::answer(int code, const char *type, const char *content, size_t size) {
  code_ = code;
  std::vector<Pair> list{{"Content-Type", type && *type ? type : "text/html"}};
  bool unknown = contentLength_ == CONTENT_LENGTH_UNKNOWN;
  if (!unknown) list.push_back({"Content-Length", String(static_cast<unsigned long>(contentLength_ == CONTENT_LENGTH_NOT_SET ? size : contentLength_))});
  else if (minor_) { chunked_ = true; list.push_back({"Accept-Ranges", "none"}); list.push_back({"Transfer-Encoding", "chunked"}); }
  if (cors_) for (const char *n : {"Access-Control-Allow-Origin", "Access-Control-Allow-Methods", "Access-Control-Allow-Headers"}) list.push_back({n, "*"});
  for (auto &h : extra_) { bool same = false; for (auto &l : list) if (l.name.equalsIgnoreCase(h.name) && h.name.equalsIgnoreCase("Content-Type")) { l.value = h.value; same = true; } if (!same) list.push_back(h); }
  list.push_back({"Connection", "close"});
  String head = version() + " " + String(code) + " " + responseCodeToString(code) + "\r\n";
  for (auto &h : list) head += h.name + ": " + h.value + "\r\n";
  head += "\r\n";
  sent_ = list; extra_.clear(); contentLength_ = CONTENT_LENGTH_NOT_SET;
  client_.write(head.c_str(), head.length());
  if (size) sendContent(content, size);
}
void WebServer::sendContent(const char *content, size_t size) {
  if (method_ == HTTP_HEAD) { chunked_ = chunked_ && size; return; }
  if (!chunked_) { if (size) client_.write(content, size); return; }
  char head[12];
  snprintf(head, sizeof head, "%x\r\n", static_cast<unsigned>(size));
  std::string all = head;
  if (size) all.append(content, size);
  all += "\r\n";
  client_.write(all.data(), all.size());
  if (!size) chunked_ = false;   // an empty piece is the end
}
void WebServer::startFile(size_t size, const String &name, const String &type, int code) {
  setContentLength(size);
  if (name.endsWith(".gz") && type != "application/x-gzip" && type != "application/octet-stream") sendHeader("Content-Encoding", "gzip");
  send(code, type, String());
}
const String &WebServer::responseHeader(String name) const { for (auto &h : sent_) if (h.name.equalsIgnoreCase(name)) return h.value; return none(); }
bool WebServer::hasResponseHeader(const String &name) const { for (auto &h : sent_) if (h.name.equalsIgnoreCase(name)) return true; return false; }
String WebServer::responseCodeToString(int code) {
  static const struct { int code; const char *text; } names[] = {{100, "Continue"}, {101, "Switching Protocols"}, {200, "OK"}, {201, "Created"}, {202, "Accepted"}, {203, "Non-Authoritative Information"}, {204, "No Content"}, {205, "Reset Content"}, {206, "Partial Content"},
    {300, "Multiple Choices"}, {301, "Moved Permanently"}, {302, "Found"}, {303, "See Other"}, {304, "Not Modified"}, {305, "Use Proxy"}, {307, "Temporary Redirect"}, {308, "Permanent Redirect"}, {400, "Bad Request"}, {401, "Unauthorized"}, {402, "Payment Required"},
    {403, "Forbidden"}, {404, "Not Found"}, {405, "Method Not Allowed"}, {406, "Not Acceptable"}, {408, "Request Timeout"}, {409, "Conflict"}, {410, "Gone"}, {411, "Length Required"}, {412, "Precondition Failed"}, {413, "Content Too Large"}, {414, "URI Too Long"},
    {415, "Unsupported Media Type"}, {416, "Range Not Satisfiable"}, {417, "Expectation Failed"}, {422, "Unprocessable Content"}, {429, "Too Many Requests"}, {500, "Internal Server Error"}, {501, "Not Implemented"}, {502, "Bad Gateway"}, {503, "Service Unavailable"}, {504, "Gateway Timeout"}, {505, "HTTP Version Not Supported"}};
  for (auto &n : names) if (n.code == code) return n.text;
  return String();
}

// ---------- names and passwords ----------
String WebServer::authorization() const { for (auto &h : always_) if (h.name.equalsIgnoreCase("Authorization")) return h.value; return String(); }
static String md5(const String &text) { MD5Builder m; m.begin(); m.add(text); m.calculate(); return m.toString(); }
static String value(const String &from, const char *name) {   // name="text", or name=text
  String key = String(name) + "=";
  int at = from.indexOf(key);
  while (at > 0 && isalpha(from[static_cast<unsigned>(at - 1)])) at = from.indexOf(key, static_cast<unsigned>(at + 1));   // "nonce" is also the end of "cnonce"
  if (at < 0) return String();
  unsigned start = static_cast<unsigned>(at) + key.length();
  bool quoted = from[start] == '"';
  int end = from.indexOf(quoted ? '"' : ',', start + quoted);
  return end < 0 ? from.substring(start + quoted) : from.substring(start + quoted, static_cast<unsigned>(end));
}
bool WebServer::authenticate(THandlerFunctionAuthCheck f) {
  String all = authorization();
  if (!all.length()) return false;
  std::unique_ptr<String> right;
  if (all.startsWith("Basic ")) {
    unsigned char text[257];
    size_t n = 0;
    String code = all.substring(6);
    code.trim();
    if (mbedtls_base64_decode(text, 256, &n, reinterpret_cast<const unsigned char *>(code.c_str()), code.length())) return false;
    String both(text, static_cast<unsigned>(n));
    int colon = both.indexOf(':');
    if (colon < 0) return false;
    String password = both.substring(static_cast<unsigned>(colon + 1)), extra[2] = {password, realm_};
    right.reset(f(BASIC_AUTH, both.substring(0, static_cast<unsigned>(colon)), extra));
    return right && *right == password;
  }
  if (all.startsWith("Digest ")) {
    String a = all.substring(7), user = value(a, "username"), realm = value(a, "realm"), nonce = value(a, "nonce"), uri = value(a, "uri"), response = value(a, "response"), opaque = value(a, "opaque"), qop = value(a, "qop"), nc = value(a, "nc"), cnonce = value(a, "cnonce");
    if (!user.length() || !nonce.length() || nonce != nonce_ || opaque != opaque_ || realm != realm_) return false;
    String extra[2] = {realm, uri};
    right.reset(f(DIGEST_AUTH, user, extra));
    if (!right) return false;
    String one = md5(user + ":" + realm + ":" + *right), two = md5(String(http_method_str(method_)) + ":" + uri);
    return response == md5(qop.length() ? one + ":" + nonce + ":" + nc + ":" + cnonce + ":" + qop + ":" + two : one + ":" + nonce + ":" + two);
  }
  right.reset(f(OTHER_AUTH, all, nullptr));
  return right != nullptr;
}
bool WebServer::authenticate(const char *user, const char *password) { return authenticate([=](HTTPAuthMethod mode, String name, String *) -> String * { return mode != OTHER_AUTH && name == user ? new String(password) : nullptr; }); }
bool WebServer::authenticateBasicSHA1(const char *user, const char *hash) {
  return authenticate([=](HTTPAuthMethod mode, String name, String *extra) -> String * {
    if (mode != BASIC_AUTH || name != user) return nullptr;
    SHA1Builder sha;
    uint8_t sum[20];
    sha.begin(); sha.add(extra[0]); sha.calculate(); sha.getBytes(sum);
    return base64::encode(sum, 20) == hash || sha.toString().equalsIgnoreCase(hash) ? new String(extra[0]) : nullptr;
  });
}
void WebServer::requestAuthentication(HTTPAuthMethod mode, const char *realm, const String &message) {
  realm_ = realm ? realm : "Login Required";
  if (mode == BASIC_AUTH) sendHeader("WWW-Authenticate", "Basic realm=\"" + realm_ + "\"");
  else {
    auto random = [] { String t; for (int i = 0; i < 4; i++) t += String(esp_random(), HEX); return t; };
    nonce_ = random(); opaque_ = random();
    sendHeader("WWW-Authenticate", "Digest realm=\"" + realm_ + "\", qop=\"auth\", nonce=\"" + nonce_ + "\", opaque=\"" + opaque_ + "\"");
  }
  send(401, "text/html", message);
}

// ---------- the three middlewares of the ESP32 core ----------
bool LoggingMiddleware::run(WebServer &s, Middleware::Callback next) {
  if (!out_) return next();
  out_->printf("* Connection from %s:%u\n> %s %s %s\n", s.client().remoteIP().toString().c_str(), s.client().remotePort(), http_method_str(s.method()), s.uri().c_str(), s.version().c_str());
  for (int i = 0; i < s.headers(); i++) out_->printf("> %s: %s\n", s.headerName(i).c_str(), s.header(i).c_str());
  uint32_t start = millis();
  bool r = next();
  out_->printf("* Processed in %lu ms\n< %s %d %s\n", static_cast<unsigned long>(millis() - start), s.version().c_str(), s.responseCode(), WebServer::responseCodeToString(s.responseCode()).c_str());
  for (int i = 0; i < s.responseHeaders(); i++) out_->printf("< %s: %s\n", s.responseHeaderName(i).c_str(), s.responseHeader(i).c_str());
  return r;
}
void CorsMiddleware::addCORSHeaders(WebServer &s) {
  s.sendHeader("Access-Control-Allow-Origin", origin_); s.sendHeader("Access-Control-Allow-Methods", methods_); s.sendHeader("Access-Control-Allow-Headers", headers_);
  s.sendHeader("Access-Control-Allow-Credentials", credentials_ ? "true" : "false"); s.sendHeader("Access-Control-Max-Age", String(static_cast<unsigned long>(age_)));
}
bool CorsMiddleware::run(WebServer &s, Middleware::Callback next) { addCORSHeaders(s); if (s.method() == HTTP_OPTIONS) { s.send(200); return true; } return next(); }
bool AuthenticationMiddleware::run(WebServer &s, Middleware::Callback next) { if (isAllowed(s)) return next(); s.requestAuthentication(method_, realm_.length() ? realm_.c_str() : nullptr, message_); return true; }
