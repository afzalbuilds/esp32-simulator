// MD5 (RFC 1321), SHA-1 and SHA-256 (FIPS 180-4), HMAC (RFC 2104) and Base64 (RFC 4648), written from these documents.
#include <cmath>
#include <cstring>
#include <string>

#include "../include/Arduino.h"
#include "../include/HashBuilder.h"
#include "../include/base64.h"
#include "../include/libb64/cdecode.h"
#include "../include/libb64/cencode.h"
#include "../include/mbedtls/base64.h"
#include "../include/mbedtls/md.h"
#include "../include/mbedtls/md5.h"
#include "../include/mbedtls/sha1.h"
#include "../include/mbedtls/sha256.h"

static uint32_t left(uint32_t v, int n) { return v << n | v >> (32 - n); }
static uint32_t right(uint32_t v, int n) { return v >> n | v << (32 - n); }

class SimHash {
 public:
  explicit SimHash(int kind) : kind_(kind) {
    static const uint32_t start[5] = {0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0};
    if (kind == 256) for (int i = 0; i < 8; i++) h_[i] = root(i, 2); else memcpy(h_, start, sizeof start);
  }
  size_t size() const { return kind_ == 5 ? 16 : kind_ == 1 ? 20 : 32; }
  void add(const uint8_t *data, size_t n) { total_ += n; while (n--) { block_[at_++] = *data++; if (at_ == 64) { turn(); at_ = 0; } } }
  void finish(uint8_t *out) {
    uint64_t bits = total_ * 8;
    uint8_t one = 0x80, zero = 0, length[8];
    add(&one, 1);
    while (at_ != 56) add(&zero, 1);
    for (int i = 0; i < 8; i++) length[i] = static_cast<uint8_t>(bits >> 8 * (kind_ == 5 ? i : 7 - i));
    add(length, 8);
    for (size_t i = 0; i < size(); i++) out[i] = static_cast<uint8_t>(h_[i / 4] >> 8 * (kind_ == 5 ? i % 4 : 3 - i % 4));
  }

 private:
  int kind_;
  uint32_t h_[8] = {};
  uint8_t block_[64];
  size_t at_ = 0;
  uint64_t total_ = 0;

  /** The standard takes its numbers from the roots of the first primes: 32 bits behind the point. */
  static uint32_t root(int index, int which) {
    int prime = 2;
    for (int found = -1;; prime++) { bool is = true; for (int d = 2; d * d <= prime; d++) if (prime % d == 0) is = false; if (is && ++found == index) break; }
    // The exact whole number floor(prime^(1/which) * 2^32), found bit by bit. A double has not enough digits for the test, so it uses 128 bits.
    unsigned __int128 want = static_cast<unsigned __int128>(prime);
    uint64_t v = 0;
    if (which == 2) { want <<= 64; for (int b = 36; b >= 0; b--) { uint64_t t = v | 1ULL << b; if (static_cast<unsigned __int128>(t) * t <= want) v = t; } return static_cast<uint32_t>(v); }
    // third root: compare t^3 with prime * 2^96, in two steps so that nothing gets lost
    for (int b = 34; b >= 0; b--) {
      uint64_t t = v | 1ULL << b;
      unsigned __int128 square = static_cast<unsigned __int128>(t) * t, high = (square >> 64) * t, low = static_cast<unsigned __int128>(static_cast<uint64_t>(square)) * t;
      high += low >> 64;                               // t^3 = high * 2^64 + rest
      unsigned __int128 limit = want << 32;            // prime * 2^96 / 2^64
      if (high < limit) v = t;
    }
    return static_cast<uint32_t>(v);
  }
  uint32_t word(int i, bool big) const { const uint8_t *p = block_ + 4 * i; return big ? static_cast<uint32_t>(p[0]) << 24 | p[1] << 16 | p[2] << 8 | p[3] : static_cast<uint32_t>(p[3]) << 24 | p[2] << 16 | p[1] << 8 | p[0]; }
  void turn() { if (kind_ == 5) md5(); else if (kind_ == 1) sha1(); else sha256(); }
  void md5() {
    static uint32_t k[64];
    static const bool ready = [] { for (int i = 0; i < 64; i++) k[i] = static_cast<uint32_t>(std::floor(std::fabs(std::sin(i + 1.0)) * 4294967296.0)); return true; }();
    (void)ready;
    static const int s[4][4] = {{7, 12, 17, 22}, {5, 9, 14, 20}, {4, 11, 16, 23}, {6, 10, 15, 21}};
    uint32_t a = h_[0], b = h_[1], c = h_[2], d = h_[3];
    for (int i = 0; i < 64; i++) {
      uint32_t f; int g;
      switch (i / 16) {
        case 0: f = (b & c) | (~b & d); g = i; break;
        case 1: f = (d & b) | (~d & c); g = (5 * i + 1) % 16; break;
        case 2: f = b ^ c ^ d; g = (3 * i + 5) % 16; break;
        default: f = c ^ (b | ~d); g = 7 * i % 16; break;
      }
      uint32_t t = d;
      d = c; c = b; b += left(a + f + k[i] + word(g, false), s[i / 16][i % 4]); a = t;
    }
    h_[0] += a; h_[1] += b; h_[2] += c; h_[3] += d;
  }
  void sha1() {
    uint32_t w[80], a = h_[0], b = h_[1], c = h_[2], d = h_[3], e = h_[4];
    for (int i = 0; i < 80; i++) w[i] = i < 16 ? word(i, true) : left(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    for (int i = 0; i < 80; i++) {
      uint32_t f = i < 20 ? (b & c) | (~b & d) : i < 40 || i >= 60 ? b ^ c ^ d : (b & c) | (b & d) | (c & d), k = i < 20 ? 0x5a827999 : i < 40 ? 0x6ed9eba1 : i < 60 ? 0x8f1bbcdc : 0xca62c1d6;
      uint32_t t = left(a, 5) + f + e + k + w[i];
      e = d; d = c; c = left(b, 30); b = a; a = t;
    }
    h_[0] += a; h_[1] += b; h_[2] += c; h_[3] += d; h_[4] += e;
  }
  void sha256() {
    static uint32_t k[64];
    static const bool ready = [] { for (int i = 0; i < 64; i++) k[i] = root(i, 3); return true; }();
    (void)ready;
    uint32_t w[64], v[8];
    memcpy(v, h_, sizeof v);
    for (int i = 0; i < 64; i++) w[i] = i < 16 ? word(i, true) : w[i - 16] + (right(w[i - 15], 7) ^ right(w[i - 15], 18) ^ w[i - 15] >> 3) + w[i - 7] + (right(w[i - 2], 17) ^ right(w[i - 2], 19) ^ w[i - 2] >> 10);
    for (int i = 0; i < 64; i++) {
      uint32_t t1 = v[7] + (right(v[4], 6) ^ right(v[4], 11) ^ right(v[4], 25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + k[i] + w[i];
      uint32_t t2 = (right(v[0], 2) ^ right(v[0], 13) ^ right(v[0], 22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]));
      memmove(v + 1, v, 7 * sizeof v[0]);
      v[4] += t1; v[0] = t1 + t2;
    }
    for (int i = 0; i < 8; i++) h_[i] += v[i];
  }
};

// ---------- the classes of the ESP32 core ----------
HashBuilder::~HashBuilder() {}
void HashBuilder::begin() { state_ = std::make_shared<SimHash>(kind_); memset(result_, 0, sizeof result_); }
void HashBuilder::add(const uint8_t *data, size_t size) { if (state_) state_->add(data, size); }
void HashBuilder::addHexString(const char *text) { std::string bytes(strlen(text) / 2, '\0'); size_t n = hex2bytes(reinterpret_cast<unsigned char *>(&bytes[0]), bytes.size(), text); add(reinterpret_cast<const uint8_t *>(bytes.data()), n); }
bool HashBuilder::addStream(Stream &stream, size_t most) {
  uint8_t buffer[512];
  while (most > 0 && stream.available()) { size_t n = stream.readBytes(buffer, min(most, sizeof buffer)); if (!n) return false; add(buffer, n); most -= n; }
  return true;
}
void HashBuilder::calculate() { if (state_) state_->finish(result_); state_.reset(); }
void HashBuilder::getBytes(uint8_t *out) { memcpy(out, result_, size_); }
void HashBuilder::getChars(char *out) { bytes2hex(out, size_ * 2 + 1, result_, size_); }
String HashBuilder::toString() { return bytes2hex(result_, size_); }

static int digit(char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1; }
size_t HEXBuilder::hex2bytes(unsigned char *out, size_t most, const char *text) { size_t n = 0; for (; n < most && digit(text[2 * n]) >= 0 && digit(text[2 * n + 1]) >= 0; n++) out[n] = static_cast<unsigned char>(digit(text[2 * n]) << 4 | digit(text[2 * n + 1])); return n; }
size_t HEXBuilder::bytes2hex(char *out, size_t most, const unsigned char *data, size_t size) {
  size_t n = 0;
  for (; n < size && 2 * n + 2 < most; n++) { out[2 * n] = "0123456789abcdef"[data[n] >> 4]; out[2 * n + 1] = "0123456789abcdef"[data[n] & 15]; }
  if (most) out[2 * n] = 0;
  return 2 * n;
}
String HEXBuilder::bytes2hex(const unsigned char *data, size_t size) { std::string t(size * 2 + 1, '\0'); bytes2hex(&t[0], t.size(), data, size); return String(t.c_str()); }
bool HEXBuilder::isHexString(const char *text, size_t length) { if (length % 2) return false; for (size_t i = 0; i < length; i++) if (digit(text[i]) < 0) return false; return true; }

// ---------- Base64 ----------
static const char letters[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
static std::string toBase64(const uint8_t *d, size_t n) {
  std::string out;
  for (size_t i = 0; i < n; i += 3) {
    uint32_t v = d[i] << 16 | (i + 1 < n ? d[i + 1] << 8 : 0) | (i + 2 < n ? d[i + 2] : 0);
    out += letters[v >> 18]; out += letters[v >> 12 & 63]; out += i + 1 < n ? letters[v >> 6 & 63] : '='; out += i + 2 < n ? letters[v & 63] : '=';
  }
  return out;
}
String base64::encode(const uint8_t *data, size_t size) { return String(toBase64(data, size)); }
extern "C" {
int mbedtls_base64_encode(unsigned char *out, size_t most, size_t *length, const unsigned char *data, size_t size) {
  std::string text = toBase64(data, size);
  *length = text.size() + (most > text.size() ? 0 : 1);
  if (!out || most < text.size() + 1) return MBEDTLS_ERR_BASE64_BUFFER_TOO_SMALL;
  memcpy(out, text.c_str(), text.size() + 1);
  return 0;
}
int mbedtls_base64_decode(unsigned char *out, size_t most, size_t *length, const unsigned char *text, size_t size) {
  std::string bytes;
  uint32_t v = 0;
  int bits = 0;
  for (size_t i = 0; i < size && text[i] != '='; i++) {
    if (text[i] == '\r' || text[i] == '\n') continue;
    const char *at = text[i] ? strchr(letters, text[i]) : nullptr;
    if (!at) return MBEDTLS_ERR_BASE64_INVALID_CHARACTER;
    v = v << 6 | static_cast<uint32_t>(at - letters); bits += 6;
    if (bits >= 8) { bits -= 8; bytes += static_cast<char>(v >> bits & 255); }
  }
  *length = bytes.size();
  if (!out || most < bytes.size()) return MBEDTLS_ERR_BASE64_BUFFER_TOO_SMALL;
  memcpy(out, bytes.data(), bytes.size());
  return 0;
}

// ---------- the names of the library libb64 ----------
void base64_init_encodestate(base64_encodestate *s) { s->count = 0; }
void base64_init_encodestate_nonewlines(base64_encodestate *s) { s->count = 0; }
int base64_encode_block(const char *in, int size, char *out, base64_encodestate *s) {
  int n = 0;
  for (int i = 0; i < size; i++) {
    s->rest[s->count++] = static_cast<unsigned char>(in[i]);
    if (s->count < 3) continue;
    memcpy(out + n, toBase64(s->rest, 3).data(), 4);
    n += 4; s->count = 0;
  }
  return n;
}
int base64_encode_blockend(char *out, base64_encodestate *s) {
  std::string last = toBase64(s->rest, static_cast<size_t>(s->count));
  memcpy(out, last.c_str(), last.size() + 1);
  s->count = 0;
  return static_cast<int>(last.size());
}
int base64_encode_chars(const char *in, int size, char *out) { base64_encodestate s; base64_init_encodestate(&s); int n = base64_encode_block(in, size, out, &s); return n + base64_encode_blockend(out + n, &s); }
int base64_decode_chars(const char *in, int size, char *out) { size_t n = 0; return mbedtls_base64_decode(reinterpret_cast<unsigned char *>(out), static_cast<size_t>(size), &n, reinterpret_cast<const unsigned char *>(in), static_cast<size_t>(size)) ? 0 : static_cast<int>(n); }

// ---------- the names of Mbed TLS ----------
struct mbedtls_md_info_t { int kind; unsigned char size; };
static const mbedtls_md_info_t kinds[3] = {{5, 16}, {1, 20}, {256, 32}};
const mbedtls_md_info_t *mbedtls_md_info_from_type(mbedtls_md_type_t type) { return type == MBEDTLS_MD_MD5 ? &kinds[0] : type == MBEDTLS_MD_SHA1 ? &kinds[1] : type == MBEDTLS_MD_SHA256 ? &kinds[2] : nullptr; }
unsigned char mbedtls_md_get_size(const mbedtls_md_info_t *info) { return info ? info->size : 0; }
void mbedtls_md_init(mbedtls_md_context_t *c) { memset(c, 0, sizeof *c); }
void mbedtls_md_free(mbedtls_md_context_t *c) { if (c) { delete static_cast<SimHash *>(c->state); memset(c, 0, sizeof *c); } }
int mbedtls_md_setup(mbedtls_md_context_t *c, const mbedtls_md_info_t *info, int) { c->info = info; return info ? 0 : -0x5100; }
int mbedtls_md_starts(mbedtls_md_context_t *c) { if (!c->info) return -0x5100; delete static_cast<SimHash *>(c->state); c->state = new SimHash(c->info->kind); return 0; }
int mbedtls_md_update(mbedtls_md_context_t *c, const unsigned char *data, size_t size) { if (!c->state) return -0x5100; static_cast<SimHash *>(c->state)->add(data, size); return 0; }
int mbedtls_md_finish(mbedtls_md_context_t *c, unsigned char *out) { if (!c->state) return -0x5100; static_cast<SimHash *>(c->state)->finish(out); delete static_cast<SimHash *>(c->state); c->state = nullptr; return 0; }
int mbedtls_md(const mbedtls_md_info_t *info, const unsigned char *data, size_t size, unsigned char *out) { if (!info) return -0x5100; SimHash h(info->kind); h.add(data, size); h.finish(out); return 0; }
static void pad(mbedtls_md_context_t *c, unsigned char with) { unsigned char block[64]; for (int i = 0; i < 64; i++) block[i] = c->key[i] ^ with; mbedtls_md_starts(c); mbedtls_md_update(c, block, 64); }
int mbedtls_md_hmac_starts(mbedtls_md_context_t *c, const unsigned char *key, size_t size) { if (!c->info) return -0x5100; memset(c->key, 0, 64); if (size > 64) mbedtls_md(c->info, key, size, c->key); else memcpy(c->key, key, size); pad(c, 0x36); return 0; }
int mbedtls_md_hmac_update(mbedtls_md_context_t *c, const unsigned char *data, size_t size) { return mbedtls_md_update(c, data, size); }
int mbedtls_md_hmac_finish(mbedtls_md_context_t *c, unsigned char *out) { unsigned char inner[32]; int e = mbedtls_md_finish(c, inner); if (e) return e; pad(c, 0x5c); mbedtls_md_update(c, inner, c->info->size); return mbedtls_md_finish(c, out); }
int mbedtls_md_hmac(const mbedtls_md_info_t *info, const unsigned char *key, size_t keySize, const unsigned char *data, size_t size, unsigned char *out) { mbedtls_md_context_t c; mbedtls_md_init(&c); mbedtls_md_setup(&c, info, 1); int e = mbedtls_md_hmac_starts(&c, key, keySize); if (!e) { mbedtls_md_hmac_update(&c, data, size); e = mbedtls_md_hmac_finish(&c, out); } mbedtls_md_free(&c); return e; }

#define SAME_FOR(name, type) \
  void mbedtls_##name##_init(mbedtls_##name##_context *c) { mbedtls_md_init(c); mbedtls_md_setup(c, mbedtls_md_info_from_type(type), 0); } \
  void mbedtls_##name##_free(mbedtls_##name##_context *c) { mbedtls_md_free(c); } \
  int mbedtls_##name##_update(mbedtls_##name##_context *c, const unsigned char *data, size_t size) { return mbedtls_md_update(c, data, size); } \
  int mbedtls_##name##_finish(mbedtls_##name##_context *c, unsigned char *out) { return mbedtls_md_finish(c, out); }
SAME_FOR(md5, MBEDTLS_MD_MD5)
SAME_FOR(sha1, MBEDTLS_MD_SHA1)
SAME_FOR(sha256, MBEDTLS_MD_SHA256)
int mbedtls_md5_starts(mbedtls_md5_context *c) { return mbedtls_md_starts(c); }
int mbedtls_sha1_starts(mbedtls_sha1_context *c) { return mbedtls_md_starts(c); }
int mbedtls_sha256_starts(mbedtls_sha256_context *c, int) { return mbedtls_md_starts(c); }
int mbedtls_md5(const unsigned char *data, size_t size, unsigned char *out) { return mbedtls_md(mbedtls_md_info_from_type(MBEDTLS_MD_MD5), data, size, out); }
int mbedtls_sha1(const unsigned char *data, size_t size, unsigned char *out) { return mbedtls_md(mbedtls_md_info_from_type(MBEDTLS_MD_SHA1), data, size, out); }
int mbedtls_sha256(const unsigned char *data, size_t size, unsigned char *out, int) { return mbedtls_md(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), data, size, out); }
}
