#include "probe.h"
#include <Preferences.h>
void setup() {
  begin(); Preferences p; p.begin("probe-keys"); p.clear();
  num("fresh.16", p.putInt("abcdefghijklmnop", 1)); num("fresh.16.isKey.15", p.isKey("abcdefghijklmno")); num("fresh.16.isKey.16", p.isKey("abcdefghijklmnop")); num("fresh.17", p.putInt("abcdefghijklmnopq", 1));
  num("put.15", p.putInt("abcdefghijklmno", 1)); num("same.16", p.putInt("abcdefghijklmnop", 1)); num("other.16", p.putInt("abcdefghijklmnop", 2)); num("read.15", p.getInt("abcdefghijklmno", -1)); num("read.16", p.getInt("abcdefghijklmnop", -1)); num("isKey.16", p.isKey("abcdefghijklmnop")); num("isKey.40", p.isKey("abcdefghijklmno-and-so-on-and-so-on-and-so")); num("read.40", p.getInt("abcdefghijklmno-and-so-on-and-so-on-and-so", -1));
  num("same.17", p.putInt("abcdefghijklmnopq", 1)); num("string.16", p.putString("abcdefghijklmnop", "x")); num("bytes.16", p.putBytes("abcdefghijklmnop", "x", 1)); num("remove.16", p.remove("abcdefghijklmnop")); num("after.remove", p.isKey("abcdefghijklmno"));
  num("empty", p.putInt("", 5)); num("empty.read", p.getInt("", -1)); num("empty.isKey", p.isKey("")); num("empty.string", p.putString("", "text")); num("space", p.putInt("with space", 5)); num("space.read", p.getInt("with space", -1)); num("percent", p.putInt("a%20b", 5)); num("text.3999", 0);
  p.clear(); String s; while (s.length() < 3999) s += "x"; num("string.3999", p.putString("s", s)); num("string.3999.read", p.getString("s").length()); s += "x"; num("string.4000", p.putString("s", s)); num("string.after", p.getString("s").length()); num("free", p.freeEntries()); p.end();
  num("name.15", p.begin("abcdefghijklmno")); p.end(); num("name.16", p.begin("abcdefghijklmnop")); p.end(); num("name.empty", p.begin("")); p.end(); num("name.space", p.begin("my space")); p.end(); finish();
}
void loop() { delay(1000); }
