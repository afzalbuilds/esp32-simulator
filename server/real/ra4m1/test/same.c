// Does our Cortex-M4 do the same as the Cortex-M33 of the emulator rp2350js? Random programs run on both, each on a chip of its own.
// Registers, flags and memory have to be equal. The times are different on purpose: each chip has its own rules.
//   same <programs> [first number]
// Built by test/core.test.mjs from two files, because both chips use the same names: this one, and ours.c.
#include <setjmp.h>
static jmp_buf stopped;
#define ON_CRASH longjmp(stopped, 1)
#define IGNORED_WRITE chip_stop()
#include "../../pico/chip.c"
#include <stdio.h>
int host_pin(double t, int pin, int level) { return 0; }
int host_modes(double t, uint32_t a, uint32_t b, uint32_t c, uint32_t d, uint32_t e, uint32_t f) { return 0; }
int host_sync(double t) { return 0; }
int host_event(int kind, double t, uint32_t a, uint32_t b, uint32_t c, uint32_t d, const void* data, int length) { return 0; }
double host_math(int what, double x, double y) { return 0; }

typedef struct { uint32_t r[16], s[32], fpscr, flags; int over; } State; // over: 1 the program ended as usual, 2 it stopped at a mistake
extern void ours(const uint16_t* code, int size, uint8_t* data, State* s, int trace);
static uint64_t seed; static int trace;
static uint32_t rnd(void) { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; return (uint32_t)(seed >> 16); }
#define CODE 0x20001000u
#define DATA 0x20004000u
#define SIZE 128
static uint16_t code[SIZE]; static uint8_t start_data[8192], data1[8192], data2[8192];
#define TWO(p, q) ((uint32_t)(p) << 16 | ((q) & 0xffff))

/** A register that is no address: 0 to 7. 8 to 12 always show into the data. */
static uint32_t low(void) { return rnd() & 7; }
static uint32_t base(void) { return 8 + rnd() % 5; }
static uint32_t any(void) { uint32_t x = rnd(); return x & 0x70 ? x & 7 : 14; }     // sometimes r14: compilers use it as a usual register
static uint32_t wide(void) {
  uint32_t n = any(), d = any(), m = any(), t = any(), x = rnd();
  static const uint8_t math[10] = { 0, 1, 2, 3, 4, 8, 10, 11, 13, 14 }, sums[6] = { 0, 1, 2, 4, 5, 6 }, places[8] = { 0, 1, 2, 4, 5, 6, 17, 19 };
  switch (rnd() % 22) {
    case 0: return TWO(0xf000 | (x & 0x410) | math[(x >> 5 & 15) % 10] << 5 | n, (x >> 11 & 0x70ff) | d << 8);
    case 1: {
      static const int all[] = { 0, 10, 4, 12, 20, 28, 22, 16, 18, 24, 26 }; int k = all[rnd() % 11]; uint32_t lsb = x >> 11 & 31, w = x >> 16 & 31, field = k == 22 ? (w < lsb ? lsb : w) : k == 20 || k == 28 ? (lsb + w > 31 ? 31 - lsb : w) : w;
      if (k < 16) return TWO(0xf200 | (x & 0x400) | k << 4 | n, (x >> 11 & 0x70ff) | d << 8);
      if ((k == 18 || k == 26) && !lsb) field &= 15;
      return TWO(0xf200 | k << 4 | n, (lsb >> 2) << 12 | d << 8 | (lsb & 3) << 6 | field);
    }
    case 2: case 3: return x % 11 == 0 ? TWO(0xeac0 | n, (x >> 9 & 0x70e0) | d << 8 | m) : TWO(0xea00 | (x & 0x10) | math[(x >> 5 & 15) % 10] << 5 | n, (x >> 9 & 0x70f0) | d << 8 | m);
    case 4: return TWO(0xfa00 | (x & 0x70) | n, 0xf000 | d << 8 | m);
    case 5: case 6: return TWO(0xfa00 | (x % 6) << 4 | (x & 0x100 ? 15 : n), 0xf080 | (x >> 9 & 0x30) | d << 8 | m);
    case 7: { int k = x >> 4 & 3; return TWO(0xfa80 | k << 4 | (k & 1 ? m : n), 0xf080 | (k < 2 ? x >> 9 & 0x30 : 0) | d << 8 | m); }
    case 8: case 9: return TWO(0xfa80 | sums[x % 6] << 4 | n, 0xf000 | (x >> 9 & 0x40) | (x >> 16) % 3 << 4 | d << 8 | m);
    case 10: case 11: { int k = x >> 4 & 7, o = k == 1 ? x >> 16 & 3 : k == 7 ? 0 : x >> 16 & 1; return TWO(0xfb00 | k << 4 | n, (x & 0x100 && !(k == 0 && o) && k != 6 ? 15 : t) << 12 | d << 8 | o << 4 | m); }
    case 12: { static const int k[] = { 0x80, 0x9f, 0xa0, 0xbf, 0xc0, 0xc8, 0xc9, 0xca, 0xcb, 0xcc, 0xcd, 0xdc, 0xdd, 0xe0, 0xe6 }; int o = k[rnd() % 15]; bool div = (o & 15) == 15; if (t == d) t = (d + 1) & 7; return TWO(0xfb00 | (o & 0xf0) | n, (div ? 15 : t) << 12 | d << 8 | (o & 15) << 4 | m); }
    case 13: { uint32_t k = x & 0x70; if (k >= 0x60) k &= 0x1f; if (k & 0x10 && k < 0x40) k |= x & 0x100; return TWO(0xf880 | k | base(), t << 12 | (x >> 9 & 0x3ff)); }
    case 14: { uint32_t k = x & 0x70, how = places[x >> 20 & 7] ; if (k >= 0x60) k &= 0x1f; if (k & 0x10 && k < 0x40) k |= x & 0x100; static const uint16_t ways[6] = { 0xc00, 0x900, 0xb00, 0xd00, 0xf00, 0xe00 }; return TWO(0xf800 | k | base(), t << 12 | ways[how % 6] | (x >> 9 & 0xfc)); }
    case 15: return TWO(0xe840 | (x & 0x190) | 0x100 | base(), t << 12 | d << 8 | (x >> 9 & 0x3f));
    case 16: return TWO((x & 1 ? 0xe880 : 0xe900) | (x & 0x10) | base(), (x >> 9 & 0xff) | 1 << (x >> 20 & 7));
    case 17: return 0xf0008000;                                         // make() turns it into a jump
    case 18: return TWO(0xf000 | (x >> 6) % 14 << 6, 0x8000);
    case 19: return x & 1 ? TWO(0xf3ef, 0x8000 | d << 8) : TWO(0xf380 | n, 0x8c00);
    case 20: return TWO(0xe840 | (x & 0x10) | base(), t << 12 | (x & 0x10 ? 15 : d) << 8 | (x >> 9 & 0x3f));
    default: return TWO(0xf3bf, 0x8f4f);
  }
}
static uint32_t with_fpu(void) {
  uint32_t x = rnd(), D = x & 0x40, NM = x >> 8 & 0xa0, s = x & 0x4000 ? 0x40 : 0, n = rnd() & 7, m = rnd() & 7, t = rnd() & 7;
  static const uint8_t two[7] = { 0, 1, 2, 3, 8, 9, 10 }, one[14] = { 0, 1, 2, 3, 4, 5, 8, 12, 13, 10, 11, 14, 15, 8 };
  switch (rnd() % 9) {
    case 0: case 1: case 2: { int k = two[rnd() % 7]; if (k == 8) s = 0; return TWO(0xee00 | k << 4 | D | n, t << 12 | 0xa00 | NM | s | m); }
    case 3: case 4: { int k = one[rnd() % 14]; return TWO(0xeeb0 | D | k, t << 12 | 0xa40 | (k == 5 ? NM & 0x80 : NM | m)); }
    case 5: return TWO(0xeeb0 | D | (x >> 20 & 15), t << 12 | 0xa00 | m);
    case 6: return TWO(0xee00 | (x >> 9 & 16) | n, low() << 12 | 0xa10 | (NM & 0x80));
    case 7: return x & 0x8000 ? TWO(0xed80 | (x >> 9 & 0x10) | D | base(), t << 12 | 0xa00 | (x >> 23 & 31)) : TWO(0xec80 | (x >> 9 & 0x10) | base(), t << 12 | 0xb00 | (2 + 2 * (x >> 23 & 3)));
    default: return x & 0x80000 ? TWO(0xeef1, 0xfa10) : TWO(0xec40 | (x >> 9 & 0x10) | low(), low() << 12 | 0xa10 | NM & 0x20 | m);
  }
}
static uint16_t narrow(void) {
  uint32_t x = rnd();
  switch (rnd() % 12) {
    case 0: case 1: return x & 0x1fff;                                   // shifts, ADD, SUB
    case 2: case 3: return 0x2000 | (x & 0x1fff);                        // with a number
    case 4: case 5: return 0x4000 | (x & 0x3ff);                         // two registers
    case 6: return 0x4400 | (x & 0x100) | (x >> 9 & 0x7f & ~0x40) | (x & 0x200 ? 0 : 0); // ADD, CMP with high registers to read
    case 7: return 0xb200 | (x & 0xff);
    case 8: { uint32_t k = x >> 8 & 3; return 0xba00 | (k == 2 ? 0 : k) << 6 | (x & 63); }
    case 9: return 0xd000 | (x % 14) << 8;                               // a jump forward, see make()
    case 10: return 0xb400 | (x & 0xff) | 1;                             // PUSH
    default: return 0xb100 | (x & 0x800) | (x >> 16 & 7); // CBZ, CBNZ
  }
}
static void make(void) {
  int i = 0, floats = rnd() % 3 == 0, starts[SIZE], count = 0, jumps[SIZE], many = 0;
  while (i < SIZE - 24) {
    uint32_t k = rnd() % 16; starts[count++] = i;
    if (k == 0) { // an IT block
      uint32_t c = rnd() % 14, mask = 1 + rnd() % 15; code[i++] = 0xbf00 | c << 4 | mask; int n = 4 - __builtin_ctz(mask);
      while (n--) { if (rnd() & 1) { uint32_t w; do w = floats && rnd() & 1 ? with_fpu() : wide(); while (((w >> 16 & 0xf800) == 0xf000 && w & 0x8000) || w >> 16 == 0xeef1); code[i++] = w >> 16; code[i++] = w; } else { uint16_t s; do s = narrow(); while (s >> 12 == 13 || (s & 0xf500) == 0xb100); code[i++] = s; } }
    } else {
      uint32_t w = floats && k < 9 ? with_fpu() : k < 9 ? wide() : narrow();
      if ((w >> 16 & 0xf800) == 0xf000 && (w >> 16) < 0xf380 && (w & 0xffff) == 0x8000 || w >> 12 == 13 || (w < 65536 && (w & 0xf500) == 0xb100)) jumps[many++] = i;
      if (w >> 16) code[i++] = w >> 16;
      code[i++] = w;
    }
  }
  starts[count++] = i; starts[count++] = i + 2;
  for (int j = 0; j < many; j++) { // every jump goes to one of the next instructions
    int at = jumps[j], next = 0, to; while (starts[next] <= at) next++;
    next += rnd() % 4; to = starts[next < count ? next : count - 1] - at - 2; // in halfwords, from the usual place
    if (code[at] >> 11 == 30) { if (code[at] == 0xf000) { code[at + 1] = 0x9000 | 0x2800 | to; } else code[at + 1] |= to; } // B.W, B<condition>.W
    else if (code[at] >> 12 == 13) code[at] = (code[at] & 0xff00) | (to & 255); else { while (to < 0) to = starts[++next < count ? next : count - 1] - at - 2; code[at] |= (to & 31) << 3; }
  }
  while (i < SIZE) code[i++] = 0xbf00;
  for (i = SIZE - 6; i < SIZE; i++) code[i] = 0xe7fe; // the end: it jumps to itself
}
static bool nan_of(uint32_t x) { return (x & 0x7fffffff) > 0x7f800000; }
static RP2350* reference;
static void theirs(State* s) {
  uint8_t* mem = reference->sram; CortexM33Core* c = reference->core[0].obj;
  memcpy(mem + (CODE - 0x20000000), code, sizeof code); memcpy(mem + (DATA - 0x20000000), start_data, sizeof start_data);
  CortexM33Core_reset(c, true); M33Registers_reset(c->regs);
  memcpy(c->regs->s, s->s, 128); c->regs->fpscr = s->fpscr; ((M33CoreState*)CortexM33Core_ppb(c))->cpacr |= 0xf00000; memset(c->fpReady, 0, sizeof c->fpReady); c->fpBusyUntil = 0;
  c->regs->xpsr = 0x01000000 | s->flags; c->cycles = 1000; memcpy(c->regs->r, s->r, 64); c->regs->r[15] = CODE; c->waiting = false; c->regs->msp = s->r[13];
  s->over = 2; last_address = 0;
  if (!setjmp(stopped)) for (int i = 0; i < 400; i++) {
    uint32_t pc = c->regs->r[15]; if (pc < CODE || pc >= CODE + sizeof code) break;
    if (*(uint16_t*)(mem + (pc - 0x20000000)) == 0xe7fe) { s->over = 1; break; }
    if (trace) printf("  theirs %08x %04x %04x flags %08x r %x %x %x %x %x %x %x %x fpus %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x\n", pc, *(uint16_t*)(mem + (pc & 0xffffff)), *(uint16_t*)(mem + (pc & 0xffffff) + 2), c->regs->xpsr & 0xf80f0000, c->regs->r[0], c->regs->r[1], c->regs->r[2], c->regs->r[3], c->regs->r[4], c->regs->r[5], c->regs->r[6], c->regs->r[7], c->regs->s[0], c->regs->s[1], c->regs->s[2], c->regs->s[3], c->regs->s[4], c->regs->s[5], c->regs->s[6], c->regs->s[7], c->regs->s[8], c->regs->s[9], c->regs->s[10], c->regs->s[11], c->regs->s[12], c->regs->s[13], c->regs->s[14], c->regs->s[15]);
    uint16_t now = *(uint16_t*)(mem + (pc - 0x20000000)); // a NaN that leaves the FPU has other bits there. Arm says 0x7fc00000
    if ((now & 0xfff0) == 0xee10 || (now & 0xfff0) == 0xec50 || (now & 0xffa0) == 0xed80 || (now & 0xffb0) == 0xec80 || (now & 0xffbe) == 0xeeb2 || (now & 0xffb8) == 0xeeb8) for (int k = 0; k < 32; k++) if (nan_of(c->regs->s[k])) { s->over = 3; return; }
    if ((now & 0xfff0) == 0xfb90 && c->regs->r[now & 15] == 0x80000000u && c->regs->r[*(uint16_t*)(mem + (pc - 0x20000000) + 2) & 15] == ~0u) { s->over = 3; return; } // -2147483648 / -1 is -2147483648, as Arm says. The emulator has another answer
    CortexM33Core_executeInstruction(c);
  }
  memcpy(s->r, c->regs->r, 64); memcpy(s->s, c->regs->s, 128); s->fpscr = c->regs->fpscr & 0xf0000000; s->flags = c->regs->xpsr & 0xf80f0000; memcpy(data1, mem + (DATA - 0x20000000), sizeof data1);
}
static uint16_t at(uint32_t pc) { return pc - CODE < sizeof code ? code[(pc - CODE) / 2] : 0; }
int main(int n, char** args) {
  int programs = atoi(args[1]); uint64_t first = n > 2 ? strtoull(args[2], 0, 10) : 1; trace = n > 3 && args[3][0] == 't'; bool show = n > 3 && args[3][0] == 's'; int bad = 0, ended = 0, mistakes = 0;
  create(1); RP2350Options options = { .coreArch = "arm" }; reference = RP2350_new(&options);
  for (int k = 0; k < programs && bad < 5; k++) {
    seed = (first + k) * 0x9e3779b97f4a7c15ull; for (int i = 0; i < 8; i++) rnd();
    make();
    for (int i = 0; i < sizeof start_data; i++) start_data[i] = rnd();
    State s = { 0 };
    static const uint32_t odd[8] = { 0, 1, 0xffffffff, 0x80000000, 0x7fffffff, 0x8000, 0xffff, 0x80 };
    for (int i = 0; i < 8; i++) s.r[i] = rnd() % 3 ? rnd() ^ rnd() << 16 : odd[rnd() & 7];
    for (int i = 8; i < 13; i++) s.r[i] = DATA + 0x800 + (rnd() & 0xffc);
    s.r[13] = DATA + 0x1f00; s.r[14] = 0xffffff00;
    static const float some[10] = { 0, 1, -1, 0.5f, 3.14159f, 1e10f, -2.5e-7f, 65535.5f, -32768.7f, 1.5f };
    for (int i = 0; i < 32; i++) { union { float f; uint32_t u; } x; if (rnd() & 1) x.f = some[rnd() % 10]; else { x.u = rnd() ^ rnd() << 16; int e = x.u >> 23 & 255; if (e < 20 || e > 230) x.f = (float)(int32_t)rnd(); } s.s[i] = x.u; }
    s.flags = rnd() << 28;
    State t = s; memcpy(data2, start_data, sizeof data2);
    theirs(&s); if (s.over == 3) continue; ours(code, sizeof code, data2, &t, trace);
    if (s.over == 2 && t.over == 2) { mistakes++; if (show) printf("both %04x %04x\n", at(t.r[15]), at(t.r[15] + 2)); continue; }
    if (s.over == 1) ended++;
    int wrong = s.over != t.over ? 1 : 0;
    for (int i = 0; i < 15 && !wrong; i++) if (s.r[i] != t.r[i]) wrong = 100 + i;
    for (int i = 0; i < 32 && !wrong; i++) if (s.s[i] != t.s[i] && !(nan_of(s.s[i]) && nan_of(t.s[i]))) wrong = 200 + i;
    if (!wrong && s.fpscr != t.fpscr) wrong = 300;
    if (!wrong && s.flags != t.flags) wrong = 301;
    for (int i = 0; i < sizeof data1 && !wrong; i += 4) { uint32_t p = *(uint32_t*)(data1 + i), q = *(uint32_t*)(data2 + i); if (p != q && !(nan_of(p) && nan_of(q))) wrong = 1000 + i; }
    if (wrong) { bad++; printf("program %llu: difference %d (theirs over %d pc %08x flags %08x, ours over %d pc %08x flags %08x)\n", (unsigned long long)(first + k), wrong, s.over, s.r[15], s.flags, t.over, t.r[15], t.flags); if (s.over != t.over) { uint32_t pc = s.over == 2 ? s.r[15] : t.r[15]; printf("  stopped at %04x %04x\n", at(pc), at(pc + 2)); } }
  }
  printf("%d programs, %d ran to the end, %d stopped at a mistake on both, %d different\n", programs, ended, mistakes, bad);
  return bad != 0;
}
