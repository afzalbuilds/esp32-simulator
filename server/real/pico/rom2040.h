// The boot ROM of the RP2040, written new for this simulator. The original one is not here: a part of it, the floating point functions of
// Mark Owen, may only run on a real RP2040, or under the GPL. The functions and their numbers are those of chapter 2.8 of the RP2040 datasheet.
// In our ROM a function is only the instruction UDF with a number. The core stops there and calls rom_call(), and C does the work.
// The number of cycles of each function is about that of the original one.

enum { R_BOOT, R_CORE1, R_CRASH, R_LOOKUP, R_STOP, R_NOTHING, R_POPCOUNT, R_REVERSE, R_CLZ, R_CTZ, R_MEMSET, R_MEMCPY, R_USB_BOOT, R_ERASE, R_PROGRAM, R_WAIT, R_FLOAT = 32, R_DOUBLE = 64 };
#define ROM_VERSION 3
#define AT(n) (0x100 + 4 * (n) + 1) // the address of function n
static void rom_make(void) {
  uint32_t* words = (uint32_t*)rom; uint16_t* half = (uint16_t*)rom;
  memset(rom, 0, rom_size);
  words[0] = 0x20041f00; words[1] = AT(R_BOOT); for (int i = 2; i < 4; i++) words[i] = AT(R_CRASH);
  words[4] = 'M' | 'u' << 8 | 1 << 16 | ROM_VERSION << 24;
  half[10] = 0x400; half[11] = 0x480; half[12] = AT(R_LOOKUP);
  for (int n = 0; n < 128; n++) { half[(AT(n) - 1) / 2] = 0xde00 | n; half[(AT(n) - 1) / 2 + 1] = 0xe7fd; } // the core of the emulator steps over UDF, for example when an interrupt waits: then a jump back
  half[0x80 / 2] = 0xbf20; half[0x82 / 2] = 0xde00 | R_CORE1; half[0x84 / 2] = 0xe7fc; // the second core: WFE, look for a message, again
  half[0x90 / 2] = 0xbf30; half[0x92 / 2] = 0xe7fd;                                    // nothing to do any more: WFI, again
  static const struct { char name[3]; uint8_t what; } functions[] = { { "P3", R_POPCOUNT }, { "R3", R_REVERSE }, { "L3", R_CLZ }, { "T3", R_CTZ }, { "MS", R_MEMSET }, { "S4", R_MEMSET }, { "MC", R_MEMCPY }, { "C4", R_MEMCPY },
    { "UB", R_USB_BOOT }, { "IF", R_NOTHING }, { "EX", R_NOTHING }, { "RE", R_ERASE }, { "RP", R_PROGRAM }, { "FC", R_NOTHING }, { "CX", R_NOTHING }, { "WV", R_WAIT } };
  uint16_t* p = half + 0x400 / 2;
  for (unsigned i = 0; i < sizeof functions / sizeof *functions; i++) { *p++ = functions[i].name[0] | functions[i].name[1] << 8; *p++ = AT(functions[i].what); }
  p = half + 0x480 / 2; *p++ = 'S' | 'F' << 8; *p++ = 0x500; *p++ = 'S' | 'D' << 8; *p++ = 0x580;
  half[0x4fe / 2] = 32; half[0x57e / 2] = 32;
  for (int i = 0; i < 32; i++) { words[0x500 / 4 + i] = AT(R_FLOAT + i); words[0x580 / 4 + i] = AT(R_DOUBLE + i); }
}

/** A place in the memory as bytes, or 0 when it is not RAM, flash or ROM. */
static uint8_t* place(uint32_t at, uint32_t n) {
  if (at - 0x20000000 < ram_size && n <= ram_size - (at - 0x20000000)) return ram + (at - 0x20000000);
  if (at >> 26 == 4 && (at & 0xffffff) + n <= 0x1000000) return flash + (at & 0xffffff);
  if (at < rom_size && n <= rom_size - at) return rom + at;
  return 0;
}
static uint32_t rom_copy(uint32_t to, uint32_t from, uint32_t n) {
  uint8_t *d = to >> 28 == 2 ? place(to, n) : 0, *s = place(from, n);
  if (d && s) { memmove(d, s, n); if (n) chip_changed(to - 0x20000000, n); }
  else for (uint32_t i = 0; i < n; ) {
    if (!((to | from) + i & 3) && n - i >= 4) { RP2040_writeUint32(a, to + i, RP2040_readUint32(a, from + i)); i += 4; } else { RP2040_writeUint8(a, to + i, RP2040_readUint8(a, from + i)); i++; }
  }
  return 20 + ((to ^ from) & 3 ? n * 3 : n * 3 / 4);
}
static uint32_t rom_fill(uint32_t to, uint8_t v, uint32_t n) {
  uint8_t* d = to >> 28 == 2 ? place(to, n) : 0;
  if (d) { memset(d, v, n); if (n) chip_changed(to - 0x20000000, n); } else for (uint32_t i = 0; i < n; i++) RP2040_writeUint8(a, to + i, v);
  return 20 + n / 3;
}

// ---- floating point ----
// As the functions in the original ROM: numbers that are too small become 0, and there is no "not a number".
static uint32_t f_bits(float f) { union { float f; uint32_t u; } v = { f }; if (!(v.u & 0x7f800000)) v.u &= 0x80000000; else if ((v.u & 0x7fffffff) > 0x7f800000) v.u = (v.u & 0x80000000) | 0x7f800000; return v.u; }
static float f_of(uint32_t u) { if (!(u & 0x7f800000)) u &= 0x80000000; else if ((u & 0x7fffffff) > 0x7f800000) u &= 0xff800000; union { uint32_t u; float f; } v = { u }; return v.f; }
static uint64_t d_bits(double d) { union { double d; uint64_t u; } v = { d }; uint64_t top = 0x7ffull << 52, sign = 1ull << 63; if (!(v.u & top)) v.u &= sign; else if ((v.u & ~sign) > top) v.u = (v.u & sign) | top; return v.u; }
static double d_of(uint64_t u) { union { uint64_t u; double d; } v = { u }; v.u = d_bits(v.d); return v.d; }
static double two(int n) { union { uint64_t u; double d; } v = { (uint64_t)(1023 + (n < -1000 ? -1000 : n > 1000 ? 1000 : n)) << 52 }; return v.d; }
/** To a whole number: down, and with the largest or smallest one when it does not fit. */
static uint64_t whole(double x, int point, bool sign, int bits) {
  x = floor(x * two(point));
  double most = sign ? two(bits - 1) : two(bits), least = sign ? -most : 0;
  if (x >= most) return sign ? (1ull << (bits - 1)) - 1 : bits == 64 ? ~0ull : (1ull << bits) - 1;
  if (x <= least) return sign ? 1ull << (bits - 1) : 0;
  return x < 0 ? (uint64_t)(int64_t)x : (uint64_t)x;
}
/** One function of the table. x and y are its numbers, raw its registers. The answer goes to r. */
static void rom_float(int what, bool wide, uint32_t* r) {
  uint64_t raw = (uint64_t)r[1] << 32 | r[0]; double x = wide ? d_of(raw) : f_of(r[0]), y = wide ? d_of((uint64_t)r[3] << 32 | r[2]) : f_of(r[1]), out = 0, more = 0; int point = wide ? r[2] : r[1];
  enum { X, N32, N64 } kind = X; uint64_t n = 0;
  switch (what) {
    case 0: out = wide ? x + y : (float)x + (float)y; if (out != out) out = x; break;
    case 1: out = wide ? x - y : (float)x - (float)y; if (out != out) out = x; break;
    case 2: out = wide ? x * y : (float)x * (float)y; if (out != out) out = 0; break;
    case 3: out = wide ? x / y : (float)x / (float)y; if (out != out) out = y == 0 ? INFINITY : 0; break;
    case 4: case 5: case 21: n = (uint32_t)(x < y ? -1 : x > y); kind = N32; break;
    case 6: out = x < 0 ? -INFINITY : wide ? sqrt(x) : __builtin_sqrtf((float)x); break;
    case 7: n = whole(x, 0, true, 32); kind = N32; break;
    case 8: n = whole(x, point, true, 32); kind = N32; break;
    case 9: n = whole(x, 0, false, 32); kind = N32; break;
    case 10: n = whole(x, point, false, 32); kind = N32; break;
    case 11: out = wide ? (double)(int32_t)r[0] : (float)(int32_t)r[0]; break;
    case 12: out = (wide ? (double)(int32_t)r[0] : (float)(int32_t)r[0]) * two(-(int)r[1]); break;
    case 13: out = wide ? (double)r[0] : (float)r[0]; break;
    case 14: out = (wide ? (double)r[0] : (float)r[0]) * two(-(int)r[1]); break;
    case 15: out = host_math(1, x, 0); more = host_math(0, x, 0); break;
    case 16: case 18: out = host_math(0, x, 0); more = host_math(1, x, 0); break;
    case 17: out = host_math(2, x, 0); break;
    case 19: out = host_math(3, x, 0); break;
    case 20: out = x <= 0 ? -INFINITY : host_math(4, x, 0); break;
    case 22: out = host_math(5, x, y); break;
    case 23: out = wide ? (double)(int64_t)raw : (float)(int64_t)raw; break;
    case 24: out = (wide ? (double)(int64_t)raw : (float)(int64_t)raw) * two(-(int)r[2]); break;
    case 25: out = wide ? (double)raw : (float)raw; break;
    case 26: out = (wide ? (double)raw : (float)raw) * two(-(int)r[2]); break;
    case 27: n = whole(x, 0, true, 64); kind = N64; break;
    case 28: n = whole(x, point, true, 64); kind = N64; break;
    case 29: n = whole(x, 0, false, 64); kind = N64; break;
    case 30: n = whole(x, point, false, 64); kind = N64; break;
    case 31: if (wide) r[0] = f_bits((float)x); else { n = d_bits(x); r[0] = (uint32_t)n; r[1] = n >> 32; } return;
  }
  if (kind == N32) r[0] = (uint32_t)n;
  else if (kind == N64) { r[0] = (uint32_t)n; r[1] = n >> 32; }
  else if (wide) { n = d_bits(out); r[0] = (uint32_t)n; r[1] = n >> 32; if (what == 15 || what == 16 || what == 18) { n = d_bits(more); r[2] = (uint32_t)n; r[3] = n >> 32; } }
  else { r[0] = f_bits((float)out); if (what == 15 || what == 16 || what == 18) r[1] = f_bits((float)more); }
}
/** Cycles of the functions, about: add, subtract, multiply ... */
static const uint16_t float_cycles[2][32] = {
  { 71, 74, 58, 71, 40, 40, 63, 37, 36, 38, 38, 55, 55, 55, 55, 603, 593, 669, 600, 580, 690, 40, 599, 63, 63, 63, 63, 53, 53, 50, 50, 15 },
  { 91, 95, 155, 183, 39, 39, 169, 75, 74, 63, 62, 69, 68, 64, 62, 1617, 1618, 1891, 1700, 804, 428, 39, 2168, 69, 69, 64, 64, 64, 64, 60, 60, 23 } };

/** The time that the flash memory needs, in cycles of the chip. */
static int64_t flash_time(double microseconds) { return (int64_t)(microseconds * 1000 / cycle_ns); }
/** Returns the address where the program goes on. */
static uint32_t rom_call(CortexM0Core* core, uint32_t which, uint32_t pc) {
  uint32_t* r = core->registers; int64_t cycles = 8; uint32_t next = r[14];
  static int step; static uint32_t message[3];
  switch (which) {
    case R_BOOT: {
      if (core == a->core[1]) return 0x82;
      uint32_t* scratch = a->watchdog->scratchData;
      step = 0;
      if (scratch[4] == 0xb007c0d3 && (scratch[5] ^ -0xb007c0d3u) == scratch[7]) { uint32_t to = scratch[7]; scratch[4] = 0; if (to) { r[13] = scratch[6]; return to; } } // a program that has set the way after a restart
      bool empty = true; for (int i = 0; i < 256 && empty; i++) empty = flash[i] == 0xff;
      if (empty) { tell(18, 1, 0, 0, 0, 0, 0); return 0x90; }
      memcpy(ram + 0x41f00, flash, 256); chip_changed(0x41f00, 256); // the first 256 bytes of a program make the flash fast, then they start it
      r[13] = 0x20041f00; r[14] = 0; next = 0x20041f01; cycles = flash_time(1500);
      break;
    }
    case R_WAIT: return 0x82;
    case R_CORE1: // the first core sends 0, 0, 1, a table of vectors, a stack and the start. Each word goes back as an answer
      while (RP2040_readUint32(a, 0xd0000050) & 1) {
        uint32_t v = RP2040_readUint32(a, 0xd0000058);
        if (step < 3 ? v == (uint32_t)(step == 2) : true) { if (step >= 3) message[step - 3] = v; step++; } else step = v == 0;
        RP2040_writeUint32(a, 0xd0000054, v); core->eventRegistered = false; CortexM0Core_fireSEV(core);
        if (step == 6) { step = 0; RP2040_writeUint32(a, 0xe000ed08, message[0]); r[13] = message[1]; r[14] = 0x91; return message[2]; }
      }
      return pc + 2;
    case R_CRASH: chip_stop();
    case R_LOOKUP: { uint32_t at = r[0], found = 0; for (int i = 0; i < 64; i++, at += 4) { uint16_t name = RP2040_readUint16(a, at); if (!name) break; if (name == (r[1] & 0xffff)) { found = RP2040_readUint16(a, at + 2); break; } cycles += 7; } r[0] = found; break; }
    case R_STOP: return 0x90;
    case R_NOTHING: cycles = 100; break;
    case R_POPCOUNT: r[0] = __builtin_popcount(r[0]); cycles = 20; break;
    case R_REVERSE: { uint32_t v = 0; for (int i = 0; i < 32; i++) v = v << 1 | (r[0] >> i & 1); r[0] = v; cycles = 20; break; }
    case R_CLZ: r[0] = r[0] ? __builtin_clz(r[0]) : 32; cycles = 16; break;
    case R_CTZ: r[0] = r[0] ? __builtin_ctz(r[0]) : 32; cycles = 16; break;
    case R_MEMSET: cycles = rom_fill(r[0], r[1], r[2]); break;
    case R_MEMCPY: cycles = rom_copy(r[0], r[1], r[2]); break;
    case R_USB_BOOT: tell(18, 0, 0, 0, 0, 0, 0); core->PM = true; return 0x90;
    case R_ERASE: { uint32_t from = r[0] & 0xffffff, n = r[1]; if (from + n <= 0x1000000) { memset(flash + from, 0xff, n); chip_flash(from, n); } cycles = flash_time((n >> 16) * 150000. + ((n & 0xffff) >> 12) * 45000.); break; }
    case R_PROGRAM: {
      uint32_t to = r[0] & 0xffffff, n = r[2]; uint8_t* s = place(r[1], n);
      if (s && to + n <= 0x1000000) { for (uint32_t i = 0; i < n; i++) flash[to + i] &= s[i]; chip_flash(to, n); } // a bit can only go from 1 to 0
      cycles = flash_time(n / 256. * 400); break;
    }
    default: if (which >= R_FLOAT && which < R_DOUBLE + 32) { bool wide = which >= R_DOUBLE; int what = which & 31; rom_float(what, wide, r); cycles = float_cycles[wide][what]; } else chip_stop();
  }
  core->cycles += cycles;
  return next;
}
