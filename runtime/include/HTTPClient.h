// Asks web servers for data. http and https, with the connection of the class NetworkClient.
#pragma once
#include <memory>
#include <vector>
#include "WiFi.h"
#include "WiFiClientSecure.h"

#define HTTPCLIENT_DEFAULT_TCP_TIMEOUT (5000)
#define HTTPC_ERROR_CONNECTION_REFUSED (-1)
#define HTTPC_ERROR_SEND_HEADER_FAILED (-2)
#define HTTPC_ERROR_SEND_PAYLOAD_FAILED (-3)
#define HTTPC_ERROR_NOT_CONNECTED (-4)
#define HTTPC_ERROR_CONNECTION_LOST (-5)
#define HTTPC_ERROR_NO_STREAM (-6)
#define HTTPC_ERROR_NO_HTTP_SERVER (-7)
#define HTTPC_ERROR_TOO_LESS_RAM (-8)
#define HTTPC_ERROR_ENCODING (-9)
#define HTTPC_ERROR_STREAM_WRITE (-10)
#define HTTPC_ERROR_READ_TIMEOUT (-11)

typedef enum {
  HTTP_CODE_CONTINUE = 100, HTTP_CODE_SWITCHING_PROTOCOLS = 101, HTTP_CODE_PROCESSING = 102, HTTP_CODE_OK = 200, HTTP_CODE_CREATED = 201, HTTP_CODE_ACCEPTED = 202, HTTP_CODE_NON_AUTHORITATIVE_INFORMATION = 203,
  HTTP_CODE_NO_CONTENT = 204, HTTP_CODE_RESET_CONTENT = 205, HTTP_CODE_PARTIAL_CONTENT = 206, HTTP_CODE_MULTI_STATUS = 207, HTTP_CODE_ALREADY_REPORTED = 208, HTTP_CODE_IM_USED = 226, HTTP_CODE_MULTIPLE_CHOICES = 300,
  HTTP_CODE_MOVED_PERMANENTLY = 301, HTTP_CODE_FOUND = 302, HTTP_CODE_SEE_OTHER = 303, HTTP_CODE_NOT_MODIFIED = 304, HTTP_CODE_USE_PROXY = 305, HTTP_CODE_TEMPORARY_REDIRECT = 307, HTTP_CODE_PERMANENT_REDIRECT = 308,
  HTTP_CODE_BAD_REQUEST = 400, HTTP_CODE_UNAUTHORIZED = 401, HTTP_CODE_PAYMENT_REQUIRED = 402, HTTP_CODE_FORBIDDEN = 403, HTTP_CODE_NOT_FOUND = 404, HTTP_CODE_METHOD_NOT_ALLOWED = 405, HTTP_CODE_NOT_ACCEPTABLE = 406,
  HTTP_CODE_PROXY_AUTHENTICATION_REQUIRED = 407, HTTP_CODE_REQUEST_TIMEOUT = 408, HTTP_CODE_CONFLICT = 409, HTTP_CODE_GONE = 410, HTTP_CODE_LENGTH_REQUIRED = 411, HTTP_CODE_PRECONDITION_FAILED = 412,
  HTTP_CODE_PAYLOAD_TOO_LARGE = 413, HTTP_CODE_URI_TOO_LONG = 414, HTTP_CODE_UNSUPPORTED_MEDIA_TYPE = 415, HTTP_CODE_RANGE_NOT_SATISFIABLE = 416, HTTP_CODE_EXPECTATION_FAILED = 417, HTTP_CODE_MISDIRECTED_REQUEST = 421,
  HTTP_CODE_UNPROCESSABLE_ENTITY = 422, HTTP_CODE_LOCKED = 423, HTTP_CODE_FAILED_DEPENDENCY = 424, HTTP_CODE_UPGRADE_REQUIRED = 426, HTTP_CODE_PRECONDITION_REQUIRED = 428, HTTP_CODE_TOO_MANY_REQUESTS = 429,
  HTTP_CODE_REQUEST_HEADER_FIELDS_TOO_LARGE = 431, HTTP_CODE_INTERNAL_SERVER_ERROR = 500, HTTP_CODE_NOT_IMPLEMENTED = 501, HTTP_CODE_BAD_GATEWAY = 502, HTTP_CODE_SERVICE_UNAVAILABLE = 503,
  HTTP_CODE_GATEWAY_TIMEOUT = 504, HTTP_CODE_HTTP_VERSION_NOT_SUPPORTED = 505, HTTP_CODE_VARIANT_ALSO_NEGOTIATES = 506, HTTP_CODE_INSUFFICIENT_STORAGE = 507, HTTP_CODE_LOOP_DETECTED = 508,
  HTTP_CODE_NOT_EXTENDED = 510, HTTP_CODE_NETWORK_AUTHENTICATION_REQUIRED = 511
} t_http_codes;
typedef enum { HTTPC_TE_IDENTITY, HTTPC_TE_CHUNKED } transferEncoding_t;
typedef enum { HTTPC_DISABLE_FOLLOW_REDIRECTS, HTTPC_STRICT_FOLLOW_REDIRECTS, HTTPC_FORCE_FOLLOW_REDIRECTS } followRedirects_t;

class HTTPClient {
 public:
  HTTPClient() {}
  ~HTTPClient() { end(); }
  bool begin(NetworkClient &client, String url);
  bool begin(NetworkClient &client, String host, uint16_t port, String uri = "/", bool https = false);
  bool begin(String url) { return begin(url, nullptr); }
  bool begin(String url, const char *caCert);
  bool begin(String host, uint16_t port, String uri = "/") { return begin("http://" + host + ":" + String(port) + uri); }
  bool begin(String host, uint16_t port, String uri, const char *caCert) { return begin("https://" + host + ":" + String(port) + uri, caCert); }
  bool begin(String host, uint16_t port, String uri, const char *caCert, const char *certificate, const char *key);
  void end();
  bool connected() { return client_ && (client_->connected() || client_->available() > 0); }

  void setReuse(bool on) { reuse_ = on; }
  void setUserAgent(const String &name) { agent_ = name; }
  void setAcceptEncoding(const String &v) { accept_ = v; }
  void setAuthorization(const char *user, const char *password);
  void setAuthorization(const char *base64) { authorization_ = base64 ? base64 : ""; authorization_.replace("\n", ""); }
  void setAuthorizationType(const char *type) { authorizationType_ = type ? type : ""; }
  void setConnectTimeout(int32_t ms) { connectMs_ = ms; }
  void setTimeout(uint16_t ms) { waitMs_ = ms; }
  void setFollowRedirects(followRedirects_t follow) { follow_ = follow; }
  void setRedirectLimit(uint16_t most) { mostRedirects_ = most; }
  bool setURL(const String &url);
  void useHTTP10(bool on = true) { http10_ = on; reuse_ = !on; }
  void addHeader(const String &name, const String &value, bool first = false, bool replace = true);

  int GET() { return sendRequest("GET"); }
  int POST(String payload) { return sendRequest("POST", payload); }
  int POST(uint8_t *payload, size_t size) { return sendRequest("POST", payload, size); }
  int PUT(String payload) { return sendRequest("PUT", payload); }
  int PUT(uint8_t *payload, size_t size) { return sendRequest("PUT", payload, size); }
  int PATCH(String payload) { return sendRequest("PATCH", payload); }
  int PATCH(uint8_t *payload, size_t size) { return sendRequest("PATCH", payload, size); }
  int DELETE(String payload = String()) { return sendRequest("DELETE", payload); }
  int sendRequest(const char *type, String payload) { return sendRequest(type, reinterpret_cast<uint8_t *>(payload.begin()), payload.length()); }
  int sendRequest(const char *type, uint8_t *payload = nullptr, size_t size = 0);
  int sendRequest(const char *type, Stream *stream, size_t size = 0);

  void collectHeaders(const char *names[], const size_t count);
  void collectAllHeaders(bool on = true) { all_ = on; }
  String header(const char *name);
  String header(size_t i) { return i < got_.size() ? got_[i].value : String(); }
  String headerName(size_t i) { return i < got_.size() ? got_[i].name : String(); }
  int headers() { return static_cast<int>(got_.size()); }
  bool hasHeader(const char *name) { for (auto &h : got_) if (h.name.equalsIgnoreCase(name) && h.value.length()) return true; return false; }
  int getSize() { return size_; }
  const String &getLocation() { return location_; }
  NetworkClient &getStream();
  NetworkClient *getStreamPtr() { return connected() ? client_ : nullptr; }
  int writeToStream(Stream *out);
  String getString();
  static String errorToString(int error);

 private:
  struct Pair { String name, value; };
  std::unique_ptr<NetworkClient> own_;
  NetworkClient *client_ = nullptr;
  String host_, uri_, agent_ = "ESP32HTTPClient", accept_ = "identity;q=1,chunked;q=0.1,*;q=0", authorization_, authorizationType_ = "Basic", location_;
  uint16_t port_ = 0, waitMs_ = HTTPCLIENT_DEFAULT_TCP_TIMEOUT, mostRedirects_ = 10;
  int32_t connectMs_ = HTTPCLIENT_DEFAULT_TCP_TIMEOUT;
  bool https_ = false, reuse_ = true, canReuse_ = false, http10_ = false, chunked_ = false, read_ = false, all_ = false;
  followRedirects_t follow_ = HTTPC_DISABLE_FOLLOW_REDIRECTS;
  std::vector<Pair> send_, got_;
  std::vector<String> wanted_;
  int size_ = -1, code_ = 0;

  bool parse(String url);
  int request(const char *type, const uint8_t *payload, Stream *stream, size_t size);
  int readHead();
  bool line(String &out);
  int fail(int error);
};
