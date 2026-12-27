#pragma once
#include "../Uri.h"
/** "/files/" with a star at the end fits to everything in that folder. A question mark is one letter. */
class UriGlob : public Uri {
 public:
  explicit UriGlob(const char *uri) : Uri(uri) {}
  explicit UriGlob(const String &uri) : Uri(uri) {}
  Uri *clone() const override { return new UriGlob(_uri); }
  bool canHandle(const String &uri, std::vector<String> &) override;
};
