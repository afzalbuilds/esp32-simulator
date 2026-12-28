// The language and the small helpers of Arduino. All of this must be exactly the same.
#include "probe.h"
struct Mixed { char a; int b; short c; double d; };
enum Small { ONE, TWO };
void setup() {
  begin();
  say("sizeof", "char %d short %d int %d long %d longlong %d float %d double %d pointer %d size_t %d bool %d wchar %d", (int)sizeof(char), (int)sizeof(short), (int)sizeof(int), (int)sizeof(long), (int)sizeof(long long), (int)sizeof(float), (int)sizeof(double), (int)sizeof(void *), (int)sizeof(size_t), (int)sizeof(bool), (int)sizeof(wchar_t));
  say("sizeof.more", "longdouble %d struct %d enum %d time_t %d", (int)sizeof(long double), (int)sizeof(Mixed), (int)sizeof(Small), (int)sizeof(time_t));
  volatile char c = -1; say("char.negative", "%d", c < 0); say("char.value", "%d", (int)c);
  volatile char big = 200; say("char.200", "%d", (int)big);
  volatile long l = 2147483647L; l = l + 1; say("long.overflow", "%s", l < 0 ? "wraps" : "grows");
  volatile unsigned long ul = 0; ul = ul - 1; say("ulong.max", "%s", String((unsigned long)ul).c_str());
  volatile int i = 2147483647; i = (int)((unsigned)i + 1u); say("int.wrap", "%d", i);
  volatile int neg = -7; say("divide", "%d %d %d", neg / 2, neg % 3, neg >> 1);
  volatile float f = 1.0f / 3.0f; say("float.bits", "%.10f", (double)f); volatile double d = 1.0 / 3.0; say("double.bits", "%.17f", d);
  volatile float toBig = 1e10f; volatile float minus = -5.7f; say("float.to.int", "%d %u %d", (int)toBig, (unsigned)(uint8_t)(int)minus, (int)minus);
  volatile float nan_ = NAN; say("nan.to.int", "%d", (int)nan_);
  say("string.float", "%s %s %s %s", String(3.14159f).c_str(), String(3.14159, 4).c_str(), String(-0.004f).c_str(), String(1e10f).c_str());
  say("string.special", "%s %s %s", String(NAN).c_str(), String(INFINITY).c_str(), String(-INFINITY).c_str());
  say("string.int", "%s %s %s %s", String(-42).c_str(), String(255, HEX).c_str(), String(5, BIN).c_str(), String(64, OCT).c_str());
  say("string.neg.hex", "%s", String(-1, HEX).c_str());
  say("string.long", "%s %s", String(4294967295UL).c_str(), String(-9223372036854775807LL).c_str());
  say("string.char", "%s %s", String('A').c_str(), String((byte)65).c_str());
  String s = "Hello World"; say("string.find", "%d %d %d %d", s.indexOf('o'), s.lastIndexOf('o'), s.indexOf("xyz"), s.indexOf('o', 5));
  say("string.sub", "[%s] [%s] [%s] [%s]", s.substring(6).c_str(), s.substring(0, 5).c_str(), s.substring(5, 2).c_str(), s.substring(50).c_str());
  say("string.parse", "%ld %ld %ld %.3f %.3f", String("  12abc").toInt(), String("abc").toInt(), String("-7").toInt(), String("3.75x").toFloat(), String("x").toDouble());
  say("string.big", "%ld", String("99999999999").toInt());
  s.replace("World", "ESP32"); s.toUpperCase(); say("string.change", "%s %d", s.c_str(), s.length()); s.remove(5); say("string.remove", "[%s]", s.c_str());
  s = "  x y  "; s.trim(); say("string.trim", "[%s]", s.c_str()); s = "abc"; say("string.index", "%d %c", (int)s[10], s.charAt(1)); s += 1; s += 2.5f; s += 'z'; s += true; say("string.add", "%s", s.c_str());
  say("string.compare", "%d %d %d %d", String("a") < String("b"), String("abc").equalsIgnoreCase("ABC"), String("a").compareTo("c"), String("abc").startsWith("ab"));
  Serial.print("=print.float "); Serial.print(1.005f); Serial.print(' '); Serial.print(2.345, 3); Serial.print(' '); Serial.print(1e12); Serial.print(' '); Serial.print(-0.5f, 0); Serial.print(' '); Serial.print(NAN); Serial.print(' '); Serial.println(INFINITY);
  Serial.print("=print.int "); Serial.print(-5, HEX); Serial.print(' '); Serial.print((byte)200); Serial.print(' '); Serial.print('A'); Serial.print(' '); Serial.print((char)66); Serial.print(' '); Serial.print(true); Serial.print(' '); Serial.print(78, BIN); Serial.print(' '); Serial.println((int8_t)-3);
  Serial.print("=print.round "); for (double v : {0.125, 0.375, 2.675, 0.005, -0.125, -0.0, 0.995, 4294967000.0, 4294967100.0, -4294967100.0}) { Serial.print(v); Serial.print(' '); } Serial.println(); Serial.print("=print.round.0 "); for (double v : {0.5, 1.5, 2.5, -1.5}) { Serial.print(v, 0); Serial.print(' '); } Serial.print(1.0 / 3, 10); Serial.print(' '); Serial.println(123.456f, 5);
  say("string.round", "%s %s %s %s %s %s", String(0.125).c_str(), String(0.375).c_str(), String(2.675).c_str(), String(-0.125).c_str(), String(-0.0).c_str(), String(0.995).c_str()); say("string.round.0", "%s %s %s %s", String(0.5, 0).c_str(), String(2.5, 0).c_str(), String(-0.4, 0).c_str(), String(1.0 / 3, 10).c_str()); say("string.huge", "%s %s", String(1e20).c_str(), String(-123456789012.5, 1).c_str());
  Serial.print("=print.hex "); Serial.print(255, HEX); Serial.print(' '); Serial.print(0xabcUL, HEX); Serial.print(' '); Serial.print(-1L, BIN); Serial.print(' '); Serial.print((byte)10, HEX); Serial.print(' '); Serial.print(-1LL, HEX); Serial.print(' '); Serial.println(35, 36);
  Serial.print("=print.returns "); size_t n = Serial.print("abc"); n += Serial.println(12); Serial.printf("=print.count %d\n", (int)n);
  Serial.printf("=printf %5d|%-5d|%05d|%x|%X|%o|%c|%s|%8.3f|%e|%g|%%|%lu|%lld|%p\n", 42, 42, 42, 255, 255, 8, 'x', "text", 3.14159, 12345.678, 0.0001, 4000000000UL, -5LL, (void *)0x1234);
  say("map", "%ld %ld %ld %ld", (long)map(512, 0, 1023, 0, 255), (long)map(-5, 0, 10, 0, 100), (long)map(15, 0, 10, 0, 100), (long)map(4095, 0, 4095, 100, 0));
  say("map.odd", "%ld %ld", (long)map(5, 5, 5, 0, 10), (long)map(2047, 0, 4095, 0, 180));
  say("helpers", "%d %d %d %d %d", constrain(15, 0, 10), min(3, 7), max(3, 7), abs(-4), sq(5));
  say("round", "%ld %ld %ld %ld", (long)round(2.5), (long)round(-2.5), (long)round(3.49), lround(0.5));
  say("bits", "%d %d %d %d %d %d", bitRead(5, 0), bit(3), lowByte(0x1234), highByte(0x1234), word(1, 2), (int)_BV(4)); int b = 0; bitSet(b, 3); bitWrite(b, 0, 1); bitClear(b, 3); say("bits.change", "%d", b);
  randomSeed(42); say("random.seed", "%ld %ld %ld", random(1000), random(1000), random(10, 20)); say("random.negative", "%ld %ld", random(-5), random(-10, -5)); randomSeed(0); say("random.seed.0", "%s", random(1000000000) == random(1000000000) ? "same" : "different"); say("random.empty", "%ld %ld", random(0), random(5, 5));
  say("letters", "%d %d %d %d %d %d", isAlpha('a'), isDigit('5'), isSpace(' '), isPunct('.'), isUpperCase('A'), isHexadecimalDigit('g')); say("case", "%c %c", (char)toupper('a'), (char)tolower('Q'));
  char text[20]; dtostrf(3.14159, 8, 2, text); say("dtostrf", "[%s]", text); dtostrf(-0.125, -8, 2, text); say("dtostrf.left", "[%s]", text); dtostrf(-INFINITY, 6, 1, text); say("dtostrf.inf", "[%s]", text); itoa(-255, text, 16); say("itoa", "%s", text); itoa(-255, text, 10); say("itoa10", "%s", text); utoa(255, text, 2); say("utoa", "%s", text); ltoa(123456L, text, 10); say("ltoa", "%s", text);
  say("math", "%.6f %.6f %.6f %.6f %.6f", sin(1.0), pow(2, 0.5), sqrt(2.0), atan2(1, -1), fmod(-7, 3)); say("math.float", "%.6f %.6f %.6f", (double)sinf(1.0f), (double)expf(1.0f), (double)log10f(5.0f));
  say("constants", "%d %d %d %d %d %d %d", HIGH, LOW, INPUT, OUTPUT, INPUT_PULLUP, INPUT_PULLDOWN, OUTPUT_OPEN_DRAIN); say("constants.edge", "%d %d %d %d %d", RISING, FALLING, CHANGE, ONLOW, ONHIGH);
  say("pins", "A0 %d A3 %d A4 %d A5 %d A6 %d A7 %d A10 %d A19 %d T0 %d T9 %d", A0, A3, A4, A5, A6, A7, A10, A19, T0, T9); say("pins.bus", "TX %d RX %d SDA %d SCL %d SS %d MOSI %d MISO %d SCK %d DAC1 %d DAC2 %d", TX, RX, SDA, SCL, SS, MOSI, MISO, SCK, DAC1, DAC2);
#ifdef LED_BUILTIN
  say("led", "%d", LED_BUILTIN);
#else
  say("led", "none");
#endif
  say("arduino", "%d %s", ARDUINO >= 10800, ARDUINO_BOARD); say("core", "%d", ESP_ARDUINO_VERSION_MAJOR);
  struct tm t = {}; t.tm_year = 126; t.tm_mon = 11; t.tm_mday = 28; t.tm_hour = 9; setenv("TZ", "PKT-5", 1); tzset(); time_t when = mktime(&t); char day[60]; strftime(day, sizeof day, "%A %d %B %Y %H:%M:%S %j", &t); say("time", "%lld %s", (long long)when, day);
  time_t zero = time(nullptr); say("clock.start", "%s", zero < 100000 ? "1970" : "now");
  int x, y; say("sscanf", "%d %d %d", sscanf("12,34", "%d,%d", &x, &y), x, y); say("strtol", "%ld %ld %lu", strtol("0x1F", nullptr, 0), strtol("077", nullptr, 0), strtoul("4000000000", nullptr, 10)); char list[] = "a,b,c"; int parts = 0; for (char *p = strtok(list, ","); p; p = strtok(nullptr, ",")) parts++; say("strtok", "%d", parts);
  IPAddress ip(192, 168, 1, 50); say("ip", "%s %d %u %d", ip.toString().c_str(), ip[3], (unsigned)(uint32_t)ip, ip.fromString("300.1.1.1"));
  finish();
}
void loop() { delay(1000); }
