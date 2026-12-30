// The rare instructions of the Cortex-M4: arithmetic for signals (DSP), saturation, special registers, the rest of the FPU, and every access to
// memory that is not in the RAM or not at a usual address. core.h does all others.

static uint32_t get_xpsr(void) { return (m.nr & 0x80000000u) | (uint32_t)!m.zr << 30 | (m.c & 1) << 29 | (m.v & 1) << 28 | m.q << 27 | (m.it & 3) << 25 | (m.it >> 2) << 10 | 1 << 24 | m.ge << 16 | m.ipsr; }
static void set_flags(uint32_t x) { m.nr = x; m.zr = !(x >> 30 & 1); m.c = x >> 29 & 1; m.v = x >> 28 & 1; m.q = x >> 27 & 1; }
static void mark_nz(uint32_t x) { m.nr = m.zr = x; }

static uint32_t ld(uint32_t at, int size) {
  if (IN_RAM(at, size) || IN_FLASH(at, size)) { uint8_t* p = at < FLASH_BYTES ? flash + at : ram + (at - 0x20000000u); return size == 4 ? *(uint32_t UNALIGNED*)p : size == 2 ? *(uint16_t UNALIGNED*)p : *p; }
  uint32_t x = io_read(at, size); m.cycles += io_cycles(at, false); return x;
}
static void st(uint32_t at, uint32_t x, int size) {
  if (IN_RAM(at, size)) { uint8_t* p = ram + (at - 0x20000000u); if (size == 4) *(uint32_t UNALIGNED*)p = x; else if (size == 2) *(uint16_t UNALIGNED*)p = x; else *p = x; chip_changed(at - 0x20000000u, size); return; }
  io_write(at, x, size); m.cycles += io_cycles(at, true);
}
#define NOT_ALIGNED(at) if ((at) & 3) { set_fault(UNALIGNED_ACCESS, pc, at); return pc; }
#define UNKNOWN { set_fault(BAD_INSTRUCTION, pc, 0); return pc; }

/** AND, ADD ... with a number or a shifted register, with and without the flags. carry: the one of the shift. Returns false when there is no such instruction. */
static bool arithmetic(int k, bool s, uint32_t d, uint32_t a, bool no_n, uint32_t b, uint32_t carry) {
  uint32_t y; uint64_t sum = 0; bool logical = false;
  switch (k) {
    case 0: y = a & b; logical = true; break;
    case 1: y = a & ~b; logical = true; break;
    case 2: y = no_n ? b : a | b; logical = true; break;
    case 3: y = no_n ? ~b : a | ~b; logical = true; break;
    case 4: y = a ^ b; logical = true; break;
    case 8: sum = (uint64_t)a + b; break;
    case 10: sum = (uint64_t)a + b + m.c; break;
    case 11: b = ~b; sum = (uint64_t)a + b + m.c; break;
    case 13: b = ~b; sum = (uint64_t)a + b + 1; break;
    case 14: { uint32_t x = a; a = b; b = ~x; sum = (uint64_t)a + b + 1; break; }
    default: return false;
  }
  if (!logical) y = (uint32_t)sum;
  if (s) { mark_nz(y); if (logical) m.c = carry; else { m.c = (uint32_t)(sum >> 32); m.v = (~(a ^ b) & (a ^ y)) >> 31; } }
  if (d != 15) m.r[d] = d == 13 ? y & ~3u : y; else if (!s) return false;
  return true;
}
static int64_t fit(int64_t x, int64_t low, int64_t high) { if (x < low) { m.q = 1; return low; } if (x > high) { m.q = 1; return high; } return x; }
static uint32_t fit32(int64_t x) { return (uint32_t)fit(x, INT32_MIN, INT32_MAX); }
static int32_t half(uint32_t x, int top) { return top ? (int32_t)x >> 16 : (int32_t)(int16_t)x; }

/** SADD16, UQSUB8 and their family: two or four small numbers in one register. */
static uint32_t together(int what, int way, bool is_unsigned, uint32_t a, uint32_t b) {
  int bits = what & 3 ? 16 : 8, n = 32 / bits; uint32_t y = 0, ge = 0, mask = (1u << bits) - 1;
  for (int i = 0; i < n; i++) {
    int from = i; bool minus;
    switch (what) { case 0: case 1: minus = false; break; case 4: case 5: minus = true; break; case 2: from = !i; minus = i == 0; break; case 6: from = !i; minus = i == 1; break; default: return 0; }
    uint32_t p = a >> i * bits & mask, q = b >> from * bits & mask;
    int32_t P = is_unsigned ? (int32_t)p : (int32_t)(p << (32 - bits)) >> (32 - bits), Q = is_unsigned ? (int32_t)q : (int32_t)(q << (32 - bits)) >> (32 - bits), x = minus ? P - Q : P + Q;
    if (way == 0) { bool on = is_unsigned && !minus ? x > (int32_t)mask : x >= 0; if (on) ge |= (bits == 16 ? 3u : 1u) << (i * bits / 8); }
    else if (way == 1) { int32_t low = is_unsigned ? 0 : -(1 << (bits - 1)), high = is_unsigned ? (int32_t)mask : (1 << (bits - 1)) - 1; x = x < low ? low : x > high ? high : x; }
    else x >>= 1;
    y |= ((uint32_t)x & mask) << i * bits;
  }
  if (way == 0) m.ge = ge;
  return y;
}

// ---- the FPU ----
#define DEFAULT_NAN 0x7fc00000u
static inline float tidy(float x) { if (x != x) { union { uint32_t u; float f; } n = { DEFAULT_NAN }; return n.f; } return x; }
static double nearest(double x) { double f = __builtin_floor(x), d = x - f; return d > 0.5 || (d == 0.5 && __builtin_floor(f / 2) * 2 != f) ? f + 1 : f; }
/** a * b + c with one rounding: the product is exact in 64 bits, and the sum gets an odd last bit when something is lost. */
static float fused(float a, float b, float c) {
  double p = (double)a * b, s = p + c;
  if (s - s != 0) return tidy((float)s);
  double t = s - p, e = (p - (s - t)) + (c - t);
  if (e != 0) { union { double d; uint64_t u; } x = { s }; if (!(x.u & 1)) { x.u += (e > 0) == (s > 0) ? 1 : -1; s = x.d; } }
  return (float)s;
}
static uint32_t to_whole(double x, bool is_unsigned, bool cut, int bits) {
  if (x != x) return 0;
  if (cut) x = __builtin_trunc(x); else switch (m.fpscr >> 22 & 3) { case 0: x = nearest(x); break; case 1: x = __builtin_ceil(x); break; case 2: x = __builtin_floor(x); break; default: x = __builtin_trunc(x); }
  double low = is_unsigned ? 0 : bits == 32 ? -2147483648.0 : -32768.0, high = is_unsigned ? (bits == 32 ? 4294967295.0 : 65535.0) : bits == 32 ? 2147483647.0 : 32767.0;
  if (x < low) x = low; if (x > high) x = high;
  return is_unsigned ? (uint32_t)x : (uint32_t)(int32_t)x;
}
static float from_half(uint32_t h) {
  uint32_t sign = (h & 0x8000) << 16, e = h >> 10 & 31, f = h & 0x3ff; union { uint32_t u; float f; } x;
  if (e == 31) x.u = f ? DEFAULT_NAN : sign | 0x7f800000; else if (e) x.u = sign | (e + 112) << 23 | f << 13; else { x.f = (float)f / 16777216.0f; x.u |= sign; }
  return x.f;
}
static uint32_t to_half(float v) {
  union { float f; uint32_t u; } x = { v }; uint32_t sign = x.u >> 16 & 0x8000; double a = __builtin_fabs((double)v);
  if (v != v) return 0x7e00;
  if (a >= 65520) return sign | 0x7c00;
  if (a < 1.0 / 16384) return sign | (uint32_t)nearest(a * 16777216);
  int e = (int)(x.u >> 23 & 255) - 127; uint32_t f = (uint32_t)nearest((double)(0x800000 | (x.u & 0x7fffff)) / 8192);
  return sign | (((uint32_t)(e + 15) << 10) + f - 1024);
}
#define S(x) (*(float*)&m.s[x])
static uint32_t rare_float(uint32_t pc, uint32_t a, uint32_t b) {
  uint32_t* r = m.r; uint32_t n = a & 15, t = b >> 12, next = pc + 4; bool wide = b & 0x100; // registers of 64 bits: only moved, never calculated with
  if (!m.fpu) { set_fault(NO_FPU, pc, 0); return pc; }
  m.control |= 4;
  uint32_t sd = t << 1 | (a >> 6 & 1), sn = n << 1 | (b >> 7 & 1), sm = (b & 15) << 1 | (b >> 5 & 1);
  if ((a & 0xfe00) == 0xec00) { // memory, and two registers at once
    if ((a & 0xffe0) == 0xec40) {
      uint32_t x = wide ? (b & 15) << 1 : sm, t2 = n;
      if (t == 15 || t2 == 15 || x > 30) UNKNOWN
      if (a & 16) { r[t] = m.s[x]; r[t2] = m.s[x + 1]; } else { m.s[x] = r[t]; m.s[x + 1] = r[t2]; }
      m.cycles++; return next;
    }
    uint32_t base = n == 15 ? (pc + 4) & ~3u : r[n], count = b & 255, x = wide ? t << 1 : sd; bool up = a & 0x80, before = a & 0x100, back = a & 0x20, load = a & 0x10;
    if (wide && a & 0x40) UNKNOWN
    if (before && !back) { base += up ? count * 4 : -(count * 4); count = wide ? 2 : 1; }  // VLDR, VSTR
    else { if (before == up || !count) UNKNOWN if (!up) base -= count * 4; if (back) r[n] = up ? base + count * 4 : base; if (wide) count &= ~1u; }
    if (x + count > 32) UNKNOWN
    NOT_ALIGNED(base)
    for (uint32_t i = 0; i < count && !fault; i++) if (load) m.s[x + i] = ld(base + i * 4, 4); else st(base + i * 4, m.s[x + i], 4);
    m.cycles += count; return next;
  }
  if ((a & 0xff00) != 0xee00) UNKNOWN
  if (b & 16) {
    if (wide) { if (t == 15 || (a & 0xe0 & ~0x20) || b & 0x60) UNKNOWN uint32_t x = n << 1 | (a >> 5 & 1); if (x > 31 || b & 0x80) UNKNOWN if (a & 16) r[t] = m.s[x]; else m.s[x] = r[t]; return next; }
    if ((a & 0xffe0) == 0xee00) { if (t == 15) UNKNOWN if (a & 16) r[t] = m.s[sn]; else m.s[sn] = r[t]; return next; }
    if (a == 0xeef1) { if (t == 15) set_flags((m.fpscr & 0xf0000000) | m.q << 27); else r[t] = m.fpscr; return next; }
    if (a == 0xeee1) { if (t == 15) UNKNOWN m.fpscr = r[t] & 0xf7c0009f; return next; }
    UNKNOWN
  }
  if (wide) UNKNOWN
  bool two = b & 0x40; uint32_t k = a >> 4 & 11;
  switch (k) {
    case 0: S(sd) = tidy(S(sd) + (two ? -1 : 1) * tidy(S(sn) * S(sm))); m.cycles += 2; return next;       // VMLA, VMLS: two roundings
    case 1: S(sd) = tidy(-S(sd) + (two ? -1 : 1) * tidy(S(sn) * S(sm))); m.cycles += 2; return next;      // VNMLS, VNMLA
    case 2: S(sd) = tidy(two ? -(S(sn) * S(sm)) : S(sn) * S(sm)); return next;
    case 3: S(sd) = tidy(two ? S(sn) - S(sm) : S(sn) + S(sm)); return next;
    case 8: if (two) UNKNOWN S(sd) = tidy(S(sn) / S(sm)); m.cycles += 13; return next;
    case 9: S(sd) = fused(two ? -S(sn) : S(sn), S(sm), -S(sd)); m.cycles += 2; return next;               // VFNMS, VFNMA
    case 10: S(sd) = fused(two ? -S(sn) : S(sn), S(sm), S(sd)); m.cycles += 2; return next;               // VFMA, VFMS
  }
  if (!two) { uint32_t v = n << 4 | (b & 15); m.s[sd] = (v & 0x80) << 24 | (v & 0x40 ? 0x3e000000 : 0x40000000) | (v & 0x3f) << 19; return next; } // VMOV with a number
  bool top = b & 0x80; uint32_t x = m.s[sm];
  switch (n) {
    case 0: m.s[sd] = top ? x & 0x7fffffff : x; return next;
    case 1: if (top) { S(sd) = tidy((float)__builtin_sqrt((double)S(sm))); m.cycles += 13; } else m.s[sd] = x ^ 0x80000000u; return next;
    case 2: S(sd) = from_half(top ? x >> 16 : x & 0xffff); return next;
    case 3: { uint32_t h = to_half(S(sm)); m.s[sd] = top ? (m.s[sd] & 0xffff) | h << 16 : (m.s[sd] & 0xffff0000u) | h; return next; }
    case 4: case 5: { float p = S(sd), q = n == 5 ? 0 : S(sm); m.fpscr = (m.fpscr & 0x0fffffff) | (p < q ? 8u : p > q ? 2u : p == q ? 6u : 3u) << 28; return next; }
    case 8: S(sd) = top ? (float)(int32_t)x : (float)x; return next;
    case 12: case 13: m.s[sd] = to_whole((double)S(sm), n == 12, top, 32); return next;
    case 10: case 11: case 14: case 15: { // numbers with a fixed point
      int bits = top ? 32 : 16, frac = bits - (int)((b & 15) << 1 | (b >> 5 & 1)); bool is_unsigned = n & 1; if (frac < 0) UNKNOWN
      double by = (double)(1ull << frac); uint32_t v = m.s[sd];
      if (n < 12) { double w = bits == 32 ? (is_unsigned ? (double)v : (double)(int32_t)v) : is_unsigned ? (double)(uint16_t)v : (double)(int16_t)v; S(sd) = (float)(w / by); }
      else m.s[sd] = to_whole((double)S(sd) * by, is_unsigned, true, bits);
      return next;
    }
  }
  UNKNOWN
}

// ---- special registers ----
static bool on_psp(void) { return m.control & 2 && !m.ipsr; }
static uint32_t special(uint32_t which) {
  switch (which) {
    case 0: case 1: case 2: case 3: { uint32_t x = get_xpsr() & 0xf80f0000; return which & 1 ? x | m.ipsr : x; }
    case 5: case 7: return m.ipsr; case 8: return on_psp() ? m.other_sp : m.r[13]; case 9: return on_psp() ? m.r[13] : m.other_sp;
    case 16: return m.primask; case 17: case 18: return m.basepri; case 19: return m.faultmask; case 20: return m.control;
  }
  return 0;
}
static void set_special(uint32_t which, uint32_t x, uint32_t mask) {
  switch (which) {
    case 0: case 1: case 2: case 3: if (mask & 2) set_flags(x); if (mask & 1) m.ge = x >> 16 & 15; break;
    case 8: if (on_psp()) m.other_sp = x & ~3u; else m.r[13] = x & ~3u; break;
    case 9: if (on_psp()) m.r[13] = x & ~3u; else m.other_sp = x & ~3u; break;
    case 16: m.primask = x & 1; break;
    case 17: m.basepri = x & 0xf0; break;
    case 18: x &= 0xf0; if (x && (!m.basepri || x < m.basepri)) m.basepri = x; break;
    case 19: m.faultmask = x & 1; break;
    case 20: { bool old = on_psp(); m.control = x & 7; if (old != on_psp()) { uint32_t sp = m.r[13]; m.r[13] = m.other_sp; m.other_sp = sp; } break; }
  }
  attention = true;
}

/** Does the instruction at pc, whatever it is, and returns the address of the next one. */
static uint32_t rare(uint32_t pc) {
  uint32_t* r = m.r; uint32_t a = code16(pc), b = a >= 0xe800 ? code16(pc + 2) : 0;
  Entry* e = page_of(pc); e = e ? e + 1 + ((pc & (PAGE - 1)) >> 1) : 0;
  if (!e) UNKNOWN
  bool flags = !e->it; int op = e->op == COND ? e->op2 : e->op; uint32_t next = pc + (a >= 0xe800 ? 4 : 2);
#define R(x) ((x) == 15 ? pc + 4 : r[x])
#define JUMP(to_) { uint32_t to = (to_); m.cycles += 2; if (to >> 28 == 15 && m.ipsr) return to; if (!(to & 1)) { set_fault(BAD_STATE, to, 0); return to; } return to & ~1u; }

  // These come here only because of their address
  switch (op) {
    case LDM: case STM: {
      uint32_t list = e->imm, k = __builtin_popcount(list) * 4, at = r[e->n] - (e->m ? k : 0), from = at, to = 0;
      NOT_ALIGNED(at)
      for (uint32_t rest = list; rest && !fault; rest &= rest - 1, at += 4) { int i = __builtin_ctz(rest); if (op == STM) st(at, r[i], 4); else if (i == 15) to = ld(at, 4); else { uint32_t x = ld(at, 4); if (i != e->n || !e->d) r[i] = x; } }
      if (fault) return pc;
      if (e->d) r[e->n] = e->m ? from : from + k;
      m.cycles += k / 4;
      if (op == LDM && list & 0x8000) JUMP(to)
      return next;
    }
    case MOVE_WB: {
      uint32_t at = r[e->n], to = at + e->imm; if (!e->m) at = to;
      static const uint8_t sizes[8] = { 4, 1, 2, 1, 2, 4, 1, 2 }; int k = e->sh;
      if (k < 5) { uint32_t x = ld(at, sizes[k]); if (fault) return pc; r[e->n] = to; r[e->d] = k == 3 ? (uint32_t)(int32_t)(int8_t)x : k == 4 ? (uint32_t)(int32_t)(int16_t)x : x; }
      else { st(at, r[e->d], sizes[k]); if (fault) return pc; r[e->n] = to; }
      return next;
    }
    case LDRD: case STRD: {
      uint32_t at = r[e->n], to = at + e->imm; if (e->sh & 1) at = to;
      NOT_ALIGNED(at)
      if (op == LDRD) { uint32_t x = ld(at, 4), y = fault ? 0 : ld(at + 4, 4); if (fault) return pc; r[e->d] = x; r[e->m] = y; } else { st(at, r[e->d], 4); if (!fault) st(at + 4, r[e->m], 4); if (fault) return pc; }
      if (e->sh & 2) r[e->n] = to;
      m.cycles += 2; return next;
    }
    case TBB: case TBH: { uint32_t at = (e->n == 15 ? e->imm : r[e->n]) + (r[e->m] << (op == TBH)), k = ld(at, op == TBH ? 2 : 1); m.cycles += 3; return fault ? pc : e->imm + 2 * k; }
    case LOCK_LOAD: case LOCK_STORE: {
      uint32_t at = r[e->n] + e->imm; int size = 1 << e->sh;
      if (at & (size - 1)) { set_fault(UNALIGNED_ACCESS, pc, at); return pc; }
      if (op == LOCK_LOAD) { uint32_t x = ld(at, size); if (fault) return pc; r[e->d] = x; m.open = true; return next; }
      if (m.open) st(at, r[e->d], size); r[e->m] = !m.open; m.open = false; return next;
    }
    case FP_LOAD: case FP_STORE: set_fault(UNALIGNED_ACCESS, pc, r[e->n] + e->imm); return pc;
  }

  if (a < 0xe800) {
    uint32_t d = a & 7, n = a >> 3 & 7;
    if (a >> 11 == 1 || a >> 11 == 2) { uint32_t x = r[n]; uint32_t y = a >> 11 == 1 ? 0 : (uint32_t)((int32_t)x >> 31); if (flags) { m.c = x >> 31; mark_nz(y); } r[d] = y; return next; } // by 32
    if (a >> 8 == 0x44) { uint32_t D = (a >> 4 & 8) | d, x = R(D) + R(a >> 3 & 15); if (D == 15) { m.cycles += 2; return x & ~1u; } r[D] = D == 13 ? x & ~3u : x; return next; }
    if (a >> 8 == 0x45) { arithmetic(13, true, 15, R((a >> 4 & 8) | d), false, R(a >> 3 & 15), 0); return next; }
    if (a >> 8 == 0x46) { uint32_t D = (a >> 4 & 8) | d, x = R(a >> 3 & 15); if (D == 15) { m.cycles += 2; return x & ~1u; } r[D] = D == 13 ? x & ~3u : x; return next; }
    if (a >> 8 == 0xbe) { set_fault(STOPPED, pc, a & 255); return pc; } // BKPT
    if (a >> 8 == 0xdf) { call_supervisor(); return next; }
    if ((a & 0xffe8) == 0xb660) { bool off = a & 16; if (a & 2) m.primask = off; if (a & 1) m.faultmask = off; attention = true; return next; }
    if (a == 0xbf30) { m.asleep = true; attention = true; return next; }                                       // WFI
    if (a >> 8 == 0xbf) return next;                                                                            // YIELD and other hints
    if (a >> 12 == 13 && (a >> 8 & 15) < 14) return next;                                                      // a jump to the next instruction
    if (a >> 11 == 28) return next;
    UNKNOWN
  }

  uint32_t n = a & 15, t = b >> 12, d = b >> 8 & 15, M = b & 15, i12 = (a >> 10 & 1) << 11 | (b >> 12 & 7) << 8 | (b & 255);
  if ((a & 0xec00) == 0xec00 && (b >> 9 & 7) == 5) return rare_float(pc, a, b);
  if ((a & 0xf800) == 0xf000 && !(b & 0x8000)) {
    if (!(a & 0x200)) { uint8_t c; uint32_t v = expand_imm(i12, &c); if (arithmetic(a >> 5 & 15, a & 16, d, R(n), n == 15, v, c ? c - 1u : m.c)) return next; UNKNOWN }
    uint32_t k = a >> 4 & 31, by = (b >> 12 & 7) << 2 | (b >> 6 & 3), width = b & 31;
    if (k == 0 || k == 10) { uint32_t base = n == 15 ? (pc + 4) & ~3u : r[n], x = k ? base - i12 : base + i12; if (d == 15) UNKNOWN r[d] = d == 13 ? x & ~3u : x; return next; }
    if (k == 16 || k == 18 || k == 24 || k == 26) { // SSAT, USAT
      bool is_unsigned = k >= 24; uint32_t x = R(n);
      if (k & 2 && !by) { // two halves
        uint32_t y = 0; for (int i = 0; i < 2; i++) { int32_t h = half(x, i); h = (int32_t)(is_unsigned ? fit(h, 0, (1 << (width & 15)) - 1) : fit(h, -(1 << (width & 15)), (1 << (width & 15)) - 1)); y |= ((uint32_t)h & 0xffff) << 16 * i; }
        r[d] = y; return next;
      }
      int32_t v = k & 2 ? (int32_t)x >> by : (int32_t)(x << by);
      r[d] = (uint32_t)(is_unsigned ? fit(v, 0, (1ll << width) - 1) : fit(v, -(1ll << width), (1ll << width) - 1)); return next;
    }
    UNKNOWN
  }
  if ((a & 0xf800) == 0xf000) {
    if (a == 0xf3ef) { if (d < 15) { r[d] = special(b & 255); m.cycles++; } return next; }
    if ((a & 0xfff0) == 0xf380) { if (n < 15) { set_special(b & 255, r[n], b >> 10 & 3); m.cycles++; } return next; }
    if (a == 0xf3bf) { if ((b >> 4 & 15) == 2) m.open = false; return next; }
    if (a == 0xf3af) return next;
    if ((b & 0xd000) == 0x9000 || ((b & 0xd000) == 0x8000 && (a >> 6 & 14) != 14)) return next; // a jump to the next instruction
    UNKNOWN
  }
  if ((a & 0xfe40) == 0xe840 && (a & 0x120) && n == 15 && a & 16) { // LDRD next to the program
    uint32_t at = ((pc + 4) & ~3u) + (a & 0x80 ? (b & 255) * 4 : -((b & 255) * 4)); uint32_t x = ld(at, 4), y = ld(at + 4, 4); r[t] = x; r[d] = y; m.cycles += 2; return next;
  }
  if ((a & 0xfe40) == 0xe840 && !(a & 0x120)) { // LDREX and STREX with r13 or r14
    uint32_t kind = b >> 4 & 15; bool word = !(a & 0x80); int size = word ? 4 : 1 << (kind & 3); uint32_t at = R(n) + (word ? (b & 255) * 4 : 0), to = word ? d : M;
    if (!word && kind != 4 && kind != 5) UNKNOWN
    if (at & (size - 1)) { set_fault(UNALIGNED_ACCESS, pc, at); return pc; }
    if (a & 16) { uint32_t x = ld(at, size); if (fault) return pc; r[t] = x; m.open = true; return next; }
    if (m.open) { st(at, r[t], size); if (fault) return pc; }
    r[to] = !m.open; m.open = false; return next;
  }
  if ((a & 0xfe40) == 0xe800) { // LDM with its own address register in the list
    uint32_t list = b, k = __builtin_popcount(list) * 4, at = R(n) - (a & 0x100 ? k : 0); bool load = a & 16; uint32_t to = 0;
    if (!list || (a >> 7 & 3) % 3 == 0 || n == 15) UNKNOWN
    NOT_ALIGNED(at)
    uint32_t end = a & 0x100 ? at : at + k;
    for (uint32_t rest = list; rest && !fault; rest &= rest - 1, at += 4) { int i = __builtin_ctz(rest); if (!load) st(at, r[i], 4); else if (i == 15) to = ld(at, 4); else r[i] = ld(at, 4); }
    if (fault) return pc;
    if (a & 0x20) r[n] = end;
    m.cycles += k / 4;
    if (load && list & 0x8000) JUMP(to)
    return next;
  }
  if ((a & 0xfe00) == 0xea00) {
    uint32_t type = b >> 4 & 3, by = (b >> 12 & 7) << 2 | (b >> 6 & 3), x = R(M), k = a >> 5 & 15, c = m.c;
    if (type == 0) { if (by) { c = x >> (32 - by) & 1; x <<= by; } }
    else if (type == 3 && !by) { uint32_t old = m.c; c = x & 1; x = old << 31 | x >> 1; }
    else if (!by) { c = x >> 31; x = type == 1 ? 0 : (uint32_t)((int32_t)x >> 31); }
    else { c = x >> (by - 1) & 1; x = type == 1 ? x >> by : type == 2 ? (uint32_t)((int32_t)x >> by) : x >> by | x << (32 - by); }
    if (k == 6) { r[d] = type & 2 ? (R(n) & 0xffff0000u) | (x & 0xffff) : (x & 0xffff0000u) | (R(n) & 0xffff); return next; } // PKHTB, PKHBT
    if (arithmetic(k, a & 16, d, R(n), n == 15, x, c)) return next;
    UNKNOWN
  }
  if ((a & 0xfe00) == 0xf800) {
    bool load = a & 16, sign = a & 0x100; int size = 1 << (a >> 5 & 3); uint32_t at, back = 0; bool move = false;
    if (size == 8 || (sign && !load) || (n == 15 && !load)) UNKNOWN
    if (n == 15) at = ((pc + 4) & ~3u) + (a & 0x80 ? (b & 0xfff) : -(b & 0xfff));
    else if (a & 0x80) at = r[n] + (b & 0xfff);
    else if (!(b & 0x800)) { if (b & 0x7c0) UNKNOWN at = r[n] + (r[M] << (b >> 4 & 3)); }
    else if ((b & 0xf00) == 0xe00) at = r[n] + (b & 255);       // LDRT, STRT
    else { uint32_t off = b & 0x200 ? b & 255 : -(b & 255); at = b & 0x400 ? r[n] + off : r[n]; if (b & 0x100) { move = true; back = r[n] + off; } else if (!(b & 0x400)) UNKNOWN }
    if (load) {
      uint32_t x = ld(at, size); if (fault) return pc;
      if (sign) x = size == 1 ? (uint32_t)(int32_t)(int8_t)x : (uint32_t)(int32_t)(int16_t)x;
      if (move) r[n] = back;
      m.cycles++;
      if (t == 15) { if (size != 4) return next; JUMP(x) }
      r[t] = t == 13 ? x & ~3u : x;
    } else { st(at, r[t], size); if (fault) return pc; if (move) r[n] = back; }
    return next;
  }
  if ((a & 0xff80) == 0xfa00 && (b & 0xf0f0) == 0xf000 && d < 15) { // a shift by a register, with the result in r13 or r14
    uint32_t x = r[n], by = r[M] & 255, type = a >> 5 & 3, c = m.c;
    if (by) switch (type) {
      case 0: c = by <= 32 ? x >> (32 - by) & 1 : 0; x = by < 32 ? x << by : 0; break;
      case 1: c = by <= 32 ? x >> (by - 1) & 1 : 0; x = by < 32 ? x >> by : 0; break;
      case 2: if (by > 31) { c = x >> 31; x = (uint32_t)((int32_t)x >> 31); } else { c = x >> (by - 1) & 1; x = (uint32_t)((int32_t)x >> by); } break;
      case 3: by &= 31; if (by) x = x >> by | x << (32 - by); c = x >> 31; break;
    }
    if (a & 16) { m.c = c; mark_nz(x); }
    r[d] = x; return next;
  }
  if ((a & 0xff80) == 0xfa00 && (b & 0xf080) == 0xf080) { // SXTAB and its family
    uint32_t x = r[M], by = (b >> 4 & 3) * 8, base = n == 15 ? 0 : r[n], k = a >> 4 & 7; if (by) x = x >> by | x << (32 - by);
    switch (k) {
      case 0: r[d] = base + (uint32_t)(int32_t)(int16_t)x; return next; case 1: r[d] = base + (x & 0xffff); return next;
      case 2: r[d] = ((base + (uint32_t)(int32_t)(int8_t)x) & 0xffff) | ((base >> 16) + (uint32_t)(int32_t)(int8_t)(x >> 16)) << 16; return next;
      case 3: r[d] = ((base + (x & 255)) & 0xffff) | ((base >> 16) + (x >> 16 & 255)) << 16; return next;
      case 4: r[d] = base + (uint32_t)(int32_t)(int8_t)x; return next; case 5: r[d] = base + (x & 255); return next;
    }
    UNKNOWN
  }
  if ((a & 0xff80) == 0xfa80 && (b & 0xf080) == 0xf000) { int k = a >> 4 & 7, way = b >> 4 & 3; if (way == 3 || k == 3 || k == 7) UNKNOWN r[d] = together(k, way, b & 0x40, r[n], r[M]); return next; }
  if ((a & 0xff80) == 0xfa80 && (b & 0xf0c0) == 0xf080) {
    uint32_t k = a >> 4 & 7, o = b >> 4 & 3; int64_t p = (int32_t)r[M], q = (int32_t)r[n];
    if (k == 0) { if (o & 1) q = (int32_t)fit32(2 * q); r[d] = fit32(o & 2 ? p - q : p + q); return next; } // QADD, QDADD, QSUB, QDSUB
    if (k == 2 && !o) { uint32_t mask = 0; for (int i = 0; i < 4; i++) if (m.ge >> i & 1) mask |= 255u << 8 * i; r[d] = (r[n] & mask) | (r[M] & ~mask); return next; }
    UNKNOWN
  }
  if ((a & 0xff80) == 0xfb00) {
    uint32_t k = a >> 4 & 7, o = b >> 4 & 15, x = r[n], y = r[M], add = t == 15 ? 0 : r[t]; int64_t s;
    if (o > 3) UNKNOWN
    switch (k) {
      case 0: if (o == 0) r[d] = add + x * y; else if (o == 1) r[d] = r[t] - x * y; else UNKNOWN return next;
      case 1: s = (int64_t)(half(x, o >> 1) * half(y, o & 1)) + (int32_t)add; if (s != (int32_t)s) m.q = 1; r[d] = (uint32_t)s; return next;
      case 2: s = (int64_t)half(x, 0) * half(y, o & 1) + (int64_t)half(x, 1) * half(y, !(o & 1)) + (int32_t)add; if (s != (int32_t)s) m.q = 1; r[d] = (uint32_t)s; return next;
      case 3: s = ((int64_t)(int32_t)x * half(y, o & 1) >> 16) + (int32_t)add; if (s != (int32_t)s) m.q = 1; r[d] = (uint32_t)s; return next;
      case 4: s = (int64_t)half(x, 0) * half(y, o & 1) - (int64_t)half(x, 1) * half(y, !(o & 1)) + (int32_t)add; if (s != (int32_t)s) m.q = 1; r[d] = (uint32_t)s; return next;
      case 5: r[d] = (uint32_t)((((uint64_t)add << 32) + (uint64_t)((int64_t)(int32_t)x * (int32_t)y) + (o & 1 ? 0x80000000u : 0)) >> 32); return next;
      case 6: r[d] = (uint32_t)((((uint64_t)r[t] << 32) - (uint64_t)((int64_t)(int32_t)x * (int32_t)y) + (o & 1 ? 0x80000000u : 0)) >> 32); return next;
      case 7: for (int i = 0; i < 32; i += 8) { int p = x >> i & 255, q = y >> i & 255; add += p > q ? p - q : q - p; } r[d] = add; return next;
    }
  }
  if ((a & 0xff80) == 0xfb80) {
    uint32_t k = a >> 4 & 7, o = b >> 4 & 15, x = r[n], y = r[M]; uint64_t sum = (uint64_t)r[d] << 32 | r[t]; int64_t p, q;
#define PUT64(v) { uint64_t v_ = (uint64_t)(v); r[t] = (uint32_t)v_; r[d] = (uint32_t)(v_ >> 32); return next; }
    if (k == 4 && (o & 12) == 8) PUT64(sum + (uint64_t)(int64_t)(half(x, o >> 1 & 1) * half(y, o & 1)))
    if ((k == 4 || k == 5) && (o & 14) == 12) { p = (int64_t)half(x, 0) * half(y, o & 1); q = (int64_t)half(x, 1) * half(y, !(o & 1)); PUT64(sum + (uint64_t)(k == 4 ? p + q : p - q)) }
    if (k == 6 && o == 6) PUT64((uint64_t)x * y + r[t] + r[d])
  }
  UNKNOWN
}
