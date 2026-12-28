// The HTTP client class, written from RFC 9110 and RFC 9112.
#include "../include/HTTPClient.h"
#include "../include/StreamString.h"
#include "../include/base64.h"
#include "sim.h"

using sim::hint;

bool HTTPClient::parse(String url) {
  int colon = url.indexOf(':');
  String kind = colon > 0 ? url.substring(0, static_cast<unsigned>(colon)) : String();
  if (kind != "http" && kind != "https") { hint("HTTPClient: the address must start with http:// or https://. This one is \"%s\".", url.c_str()); return false; }
  https_ = kind == "https";
  url = url.substring(static_cast<unsigned>(colon) + 3);
  int slash = url.indexOf('/'), question = url.indexOf('?');
  if (question >= 0 && (slash < 0 || question < slash)) slash = question;
  String host = slash < 0 ? url : url.substring(0, static_cast<unsigned>(slash));
  uri_ = slash < 0 ? String("/") : url.substring(static_cast<unsigned>(slash));
  if (uri_[0] == '?') uri_ = "/" + uri_;
  int at = host.lastIndexOf('@');
  if (at >= 0) { authorization_ = base64::encode(host.substring(0, static_cast<unsigned>(at))); host = host.substring(static_cast<unsigned>(at + 1)); }
  int p = host.indexOf(':');
  port_ = p < 0 ? (https_ ? 443 : 80) : static_cast<uint16_t>(host.substring(static_cast<unsigned>(p + 1)).toInt());
  host_ = p < 0 ? host : host.substring(0, static_cast<unsigned>(p));
  return host_.length() > 0;
}
bool HTTPClient::begin(NetworkClient &client, String url) {
  end();
  own_.reset();
  if (!parse(url)) return false;
  client_ = &client;
  if (https_ && !dynamic_cast<NetworkClientSecure *>(client_)) hint("The address starts with https, but the client is a WiFiClient. Use a WiFiClientSecure with setCACert() or setInsecure().");
  return true;
}
bool HTTPClient::begin(NetworkClient &client, String host, uint16_t port, String uri, bool https) { return begin(client, String(https ? "https://" : "http://") + host + ":" + String(port) + (uri.startsWith("/") ? uri : "/" + uri)); }
bool HTTPClient::begin(String url, const char *caCert) {
  end();
  if (!parse(url)) return false;
  if (https_) { auto *c = new NetworkClientSecure(); if (caCert) c->setCACert(caCert); else c->setInsecure(); own_.reset(c); } else own_.reset(new NetworkClient());
  client_ = own_.get();
  return true;
}
bool HTTPClient::begin(String host, uint16_t port, String uri, const char *caCert, const char *certificate, const char *key) {
  if (!begin(host, port, uri, caCert)) return false;
  auto *c = static_cast<NetworkClientSecure *>(own_.get());
  c->setCertificate(certificate); c->setPrivateKey(key);
  return true;
}
void HTTPClient::end() {
  if (client_ && client_->connected()) {
    client_->clear();   // what nobody has read
    if (!(reuse_ && canReuse_)) client_->stop();
  }
  send_.clear(); size_ = -1; chunked_ = read_ = false;
}
bool HTTPClient::setURL(const String &url) {   // the next page of the same server, or another server
  String host = host_; uint16_t port = port_; bool https = https_;
  if (url.startsWith("/")) { uri_ = url; return true; }
  if (!parse(url)) return false;
  if (https != https_ || host != host_ || port != port_) { if (client_) client_->stop(); canReuse_ = false; if (https != https_) { hint("HTTPClient cannot change between http and https with the same client."); return false; } }
  return true;
}
void HTTPClient::setAuthorization(const char *user, const char *password) { if (user && password) authorization_ = base64::encode(String(user) + ":" + password); }
void HTTPClient::addHeader(const String &name, const String &value, bool first, bool replace) {
  for (const char *own : {"Connection", "User-Agent", "Accept-Encoding", "Host"}) if (name.equalsIgnoreCase(own)) return;   // the class writes these itself
  if (name.equalsIgnoreCase("Authorization") && authorization_.length()) return;
  if (replace) send_.erase(std::remove_if(send_.begin(), send_.end(), [&](const Pair &h) { return h.name.equalsIgnoreCase(name); }), send_.end());
  if (first) send_.insert(send_.begin(), {name, value}); else send_.push_back({name, value});
}
void HTTPClient::collectHeaders(const char *names[], const size_t count) { wanted_.clear(); for (size_t i = 0; i < count; i++) wanted_.push_back(names[i]); }
String HTTPClient::header(const char *name) { for (auto &h : got_) if (h.name.equalsIgnoreCase(name)) return h.value; return String(); }
NetworkClient &HTTPClient::getStream() { static NetworkClient none; return client_ ? *client_ : none; }
int HTTPClient::fail(int error) { if (client_) client_->stop(); canReuse_ = false; return code_ = error; }

int HTTPClient::sendRequest(const char *type, uint8_t *payload, size_t size) { return request(type, payload, nullptr, size); }
int HTTPClient::sendRequest(const char *type, Stream *stream, size_t size) { if (!stream) return fail(HTTPC_ERROR_NO_STREAM); return request(type, nullptr, stream, size ? size : static_cast<size_t>(max(0, stream->available()))); }
int HTTPClient::request(const char *type, const uint8_t *payload, Stream *stream, size_t size) {
  String method = type;
  location_ = "";
  for (int turn = 0;; turn++) {
    if (!client_) return code_ = HTTPC_ERROR_NOT_CONNECTED;
    if (client_->connected()) client_->clear();   // the rest of an older answer
    else {
      if (WiFi.status() != WL_CONNECTED) hint("HTTPClient needs Wi-Fi. Wait until WiFi.status() is WL_CONNECTED before the request.");
      client_->setConnectionTimeout(static_cast<uint32_t>(connectMs_));
      if (!client_->connect(host_.c_str(), port_)) return fail(HTTPC_ERROR_CONNECTION_REFUSED);
    }
    bool usual = port_ == (https_ ? 443 : 80);
    String head = method + " " + uri_ + (http10_ ? " HTTP/1.0" : " HTTP/1.1") + "\r\nHost: " + host_ + (usual ? String() : ":" + String(port_)) + "\r\nUser-Agent: " + agent_ + "\r\nConnection: " + (reuse_ ? "keep-alive" : "close") + "\r\n";
    if (!http10_) head += "Accept-Encoding: " + accept_ + "\r\n";
    if (authorization_.length()) head += "Authorization: " + authorizationType_ + " " + authorization_ + "\r\n";
    for (auto &h : send_) if (!h.name.equalsIgnoreCase("Content-Length")) head += h.name + ": " + h.value + "\r\n";
    if (size || method == "POST" || method == "PUT" || method == "PATCH") head += "Content-Length: " + String(static_cast<unsigned long>(size)) + "\r\n";
    head += "\r\n";
    if (client_->write(head.c_str(), head.length()) != head.length()) return fail(HTTPC_ERROR_SEND_HEADER_FAILED);
    if (payload && size && client_->write(payload, size) != size) return fail(HTTPC_ERROR_SEND_PAYLOAD_FAILED);
    if (stream) {
      uint8_t buffer[1436];
      for (size_t left = size, n; left; left -= n) { n = stream->readBytes(buffer, min(left, sizeof buffer)); if (!n || client_->write(buffer, n) != n) return fail(HTTPC_ERROR_SEND_PAYLOAD_FAILED); }
    }
    code_ = readHead();
    if (code_ < 0) return fail(code_);
    bool moved = code_ == 301 || code_ == 302 || code_ == 303 || code_ == 307 || code_ == 308, reading = method == "GET" || method == "HEAD";
    if (!moved || !location_.length() || follow_ == HTTPC_DISABLE_FOLLOW_REDIRECTS || turn >= mostRedirects_) return code_;
    if (follow_ == HTTPC_STRICT_FOLLOW_REDIRECTS && !reading && code_ != 303) return code_;
    if (code_ == 303 || (!reading && (code_ == 301 || code_ == 302))) { method = method == "HEAD" ? "HEAD" : "GET"; payload = nullptr; stream = nullptr; size = 0; }
    String to = location_, host = host_;
    uint16_t port = port_;
    bool https = https_;
    getString();   // the page of the old address
    if (to.startsWith("//")) to = String(https_ ? "https:" : "http:") + to;
    if (to.startsWith("http")) { if (!parse(to)) return code_; }
    else uri_ = to.startsWith("/") ? to : uri_.substring(0, static_cast<unsigned>(uri_.lastIndexOf('/') + 1)) + to;
    if (host != host_ || port != port_ || https != https_) {
      client_->stop();
      if (https && !https_) authorization_ = "";
      if (https != https_ && own_) { if (https_) { auto *c = new NetworkClientSecure(); c->setInsecure(); own_.reset(c); } else own_.reset(new NetworkClient()); client_ = own_.get(); }
    }
  }
}
bool HTTPClient::line(String &out) {
  std::string t;
  for (uint32_t start = millis(); t.size() < 16384;) {
    int b = client_->read();
    if (b < 0) { if (!client_->connected() || millis() - start > waitMs_) return false; delay(1); continue; }
    start = millis();
    if (b == '\n') { if (!t.empty() && t.back() == '\r') t.pop_back(); out = String(t); return true; }
    t += static_cast<char>(b);
  }
  return false;
}
int HTTPClient::readHead() {
  got_.clear();
  for (auto &w : wanted_) got_.push_back({w, String()});
  size_ = -1; chunked_ = read_ = false; canReuse_ = reuse_;
  int code = 0;
  for (String l;;) {
    if (!line(l)) return client_->connected() ? HTTPC_ERROR_READ_TIMEOUT : HTTPC_ERROR_CONNECTION_LOST;
    if (!code) {
      if (!l.startsWith("HTTP/")) return HTTPC_ERROR_NO_HTTP_SERVER;
      code = static_cast<int>(l.substring(static_cast<unsigned>(l.indexOf(' ') + 1)).toInt());
      if (l.startsWith("HTTP/1.0")) canReuse_ = false;
      continue;
    }
    if (!l.length()) { if (code >= 200) break; code = 0; continue; }   // 100 Continue: the real answer follows
    int colon = l.indexOf(':');
    if (colon < 0) continue;
    String name = l.substring(0, static_cast<unsigned>(colon)), value = l.substring(static_cast<unsigned>(colon + 1));
    value.trim();
    if (name.equalsIgnoreCase("Content-Length")) size_ = static_cast<int>(value.toInt());
    if (name.equalsIgnoreCase("Location")) location_ = value;
    if (name.equalsIgnoreCase("Connection") && value.equalsIgnoreCase("close")) canReuse_ = false;
    if (name.equalsIgnoreCase("Transfer-Encoding")) { if (!value.equalsIgnoreCase("chunked")) return HTTPC_ERROR_ENCODING; chunked_ = true; }
    bool known = false;
    for (auto &h : got_) if (h.name.equalsIgnoreCase(name)) { h.value = h.value.length() ? h.value + "," + value : value; known = true; }
    if (!known && all_) got_.push_back({name, value});
  }
  if (code == 204 || code == 304) size_ = 0;
  return code;
}
/** Reads the page, up to its end. */
int HTTPClient::writeToStream(Stream *out) {
  if (!out) return fail(HTTPC_ERROR_NO_STREAM);
  if (!connected()) return HTTPC_ERROR_NOT_CONNECTED;
  int sum = 0;
  uint8_t buffer[1436];
  auto copy = [&](int length) -> int {   // -1: until the other side closes
    for (uint32_t start = millis(); length;) {
      int n = client_->read(buffer, length < 0 ? sizeof buffer : min<size_t>(static_cast<size_t>(length), sizeof buffer));
      if (n > 0) { if (out->write(buffer, static_cast<size_t>(n)) != static_cast<size_t>(n)) return HTTPC_ERROR_STREAM_WRITE; sum += n; if (length > 0) length -= n; start = millis(); continue; }
      if (!client_->connected()) return length < 0 ? 0 : HTTPC_ERROR_CONNECTION_LOST;
      if (millis() - start > waitMs_) return HTTPC_ERROR_READ_TIMEOUT;
      delay(1);
    }
    return 0;
  };
  int problem = 0;
  if (!chunked_) problem = copy(size_);
  else for (String l;;) {
    if (!line(l)) { problem = HTTPC_ERROR_READ_TIMEOUT; break; }
    long length = strtol(l.c_str(), nullptr, 16);
    if (length > 0 && (problem = copy(static_cast<int>(length)))) break;
    if (!line(l)) { problem = HTTPC_ERROR_READ_TIMEOUT; break; }   // the empty line behind each piece
    if (length <= 0) break;
  }
  if (problem) return fail(problem);
  read_ = true;
  if (chunked_) size_ = sum;   // nobody knew it before
  if (!canReuse_) client_->stop();
  return sum;
}
String HTTPClient::getString() {
  StreamString text;
  if (read_ || size_ == 0) return String();
  if (writeToStream(&text) < 0 && !text.length()) return String();
  return static_cast<String &>(text);
}
String HTTPClient::errorToString(int error) {
  switch (error) {
    case HTTPC_ERROR_CONNECTION_REFUSED: return "connection refused";
    case HTTPC_ERROR_SEND_HEADER_FAILED: return "send header failed";
    case HTTPC_ERROR_SEND_PAYLOAD_FAILED: return "send payload failed";
    case HTTPC_ERROR_NOT_CONNECTED: return "not connected";
    case HTTPC_ERROR_CONNECTION_LOST: return "connection lost";
    case HTTPC_ERROR_NO_STREAM: return "no stream";
    case HTTPC_ERROR_NO_HTTP_SERVER: return "no HTTP server";
    case HTTPC_ERROR_TOO_LESS_RAM: return "too less ram";
    case HTTPC_ERROR_ENCODING: return "Transfer-Encoding not supported";
    case HTTPC_ERROR_STREAM_WRITE: return "Stream write error";
    case HTTPC_ERROR_READ_TIMEOUT: return "read Timeout";
    default: return String();
  }
}
