#pragma once
#include "../Uri.h"
/** "/led/{}/{}" fits to "/led/3/on". server.pathArg(0) is "3" then. */
class UriBraces : public Uri {
 public:
  explicit UriBraces(const char *uri) : Uri(uri) {}
  explicit UriBraces(const String &uri) : Uri(uri) {}
  Uri *clone() const override { return new UriBraces(_uri); }
  void initPathArgs(std::vector<String> &found) override { int n = 0; for (int at = _uri.indexOf("{}"); at >= 0; at = _uri.indexOf("{}", static_cast<unsigned>(at) + 2)) n++; found.assign(static_cast<size_t>(n), String()); }
  bool canHandle(const String &uri, std::vector<String> &found) override;
};
