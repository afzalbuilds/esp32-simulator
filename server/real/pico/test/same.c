// Is our fast core the same as the emulator's own one? Random programs run on both, each on a chip of its own.
// Registers, flags, memory and the number of cycles have to be equal.
//   same <0|1> <programs> [first number]
#include <setjmp.h>
static jmp_buf stopped;
#define ON_CRASH longjmp(stopped, 1)
#define IGNORED_WRITE chip_stop() // the emulator's own core calls that a mistake
#include "chip.c"
#include <stdio.h>
int host_pin(double t, int pin, int level) { return 0; }
int host_modes(double t, uint32_t a, uint32_t b, uint32_t c, uint32_t d, uint32_t e, uint32_t f) { return 0; }
int host_sync(double t) { return 0; }
int host_event(int kind, double t, uint32_t a, uint32_t b, uint32_t c, uint32_t d, const void* data, int length) { return 0; }
double host_math(int what, double x, double y) { return 0; }

static uint64_t seed; static bool trace, floats;
static uint32_t rnd(void) { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; return (uint32_t)(seed >> 16); }
#define CODE 0x20010000u
#define DATA 0x20020000u

static uint32_t wide(void) {
  uint32_t n = rnd() & 15, d = rnd() & 15, m = rnd() & 15, t = rnd() & 15, x = rnd();
#define TWO(p, q) ((uint32_t)(p) << 16 | ((q) & 0xffff))
  if (floats && rnd() & 1) { // the FPU, with few registers so that one instruction waits for another
    uint32_t D = x & 0x40, NM = x >> 8 & 0xa0, s = x & 0x4000 ? 0x40 : 0; static const uint8_t two[7] = { 0, 1, 2, 3, 8, 9, 10 }, one[9] = { 0, 1, 4, 5, 6, 7, 8, 12, 13 }; n &= 3; m &= 3; t &= 3;
    switch (rnd() % 8) {
      case 0: case 1: case 2: { int k = two[rnd() % 7]; if (k == 8) s = 0; return TWO(0xee00 | k << 4 | D | n, t << 12 | 0xa00 | NM | s | m); }
      case 3: { int k = one[rnd() % 9]; return TWO(0xeeb0 | D | k, t << 12 | 0xa40 | (k == 5 ? NM & 0x80 : NM | m)); }
      case 4: return TWO(0xeeb0 | D | (d & 15), t << 12 | 0xa00 | m);
      case 5: return TWO(0xee00 | (x >> 9 & 16) | n, (d < 13 ? d : 3) << 12 | 0xa10 | (NM & 0x80));
      case 6: return TWO(0xed00 | (x >> 9 & 0x90) | D | (x >> 20 & 7), t << 12 | 0xa00 | (x >> 23 & 31));
      default: return x & 0x40000 ? TWO(0xeef1, 0xfa10) : x & 0x80000 ? TWO(0xfe80 | D | n, t << 12 | 0xa00 | NM | s | m) : TWO(0xfe00 | D | (x >> 16 & 0x30) | n, t << 12 | 0xa00 | NM | m);
    }
  }
  switch (rnd() % 16) {
    case 0: return TWO(0xf000 | (x & 0x5f0) | n, (x >> 11 & 0x70ff) | d << 8);              // numbers
    case 1: return TWO(0xf200 | (x & 0x5f0) | n, (x >> 11 & 0x70ff) | d << 8);
    case 2: case 3: return TWO(0xea00 | (x & 0x1f0) | n, (x >> 9 & 0x70f0) | d << 8 | m);   // shifted registers
    case 4: return TWO(0xfa00 | (x & 0x70) | n, 0xf000 | d << 8 | m);
    case 5: return TWO(0xfa00 | (x & 0x50) | 15, 0xf080 | d << 8 | m);
    case 6: return TWO(0xfa90 | (x & 0x20) | m, 0xf080 | (x >> 9 & 0x30) | d << 8 | m);
    case 7: return TWO(0xfb00 | (x & 0xf0) | n, t << 12 | d << 8 | (x & 1 ? 0 : x & 2 ? 0xf0 : 0x10) | m);
    case 8: return TWO(0xf800 | (x & 0x1f0) | n, t << 12 | (x >> 9 & 0xfff));
    case 9: return TWO(0xf800 | (x & 0x170) | n, t << 12 | 0x800 | (x >> 9 & 0x7ff));
    case 10: return TWO(0xf800 | (x & 0x170) | n, t << 12 | (x >> 9 & 0x30) | m);
    case 11: return TWO(0xe840 | (x & 0x1b0) | n, t << 12 | d << 8 | (x >> 9 & 0xff));
    case 12: return TWO(0xe800 | (x & 0x1b0) | n, x >> 9 & 0x5fff);
    case 13: return TWO(0xf000, 0x8000 | (x & 6) >> 1);                                      // jumps a little forward
    case 14: return TWO(0xf000, 0xb800 | (x & 6) >> 1);
    default: return TWO(0xf3bf, 0x8f4f);
  }
}
typedef struct { uint32_t r[16], flags; int64_t cycles; bool stop; uint64_t sum; } State;
static uint32_t start_regs[16], start_flags, start_floats[32], start_fpscr; static uint16_t code[1024]; static uint8_t data[8192]; // the pointers show into the middle

static State one(bool fast, RP2040* A, RP2350* B, int length) {
  State s = { 0 };
  uint8_t* mem = kind ? B->sram : A->sram;
  memcpy(mem + (CODE - 0x20000000), code, sizeof code); memcpy(mem + (DATA - 0x20000000) - 4096, data, sizeof data);
  if (fast) forget_ram(CODE - 0x20000000, sizeof code);
  void* core = kind ? B->core[0].obj : (void*)A->core[0];
  uint32_t* r; int64_t* cy; bool* waiting; CortexM33Core* c33 = core; CortexM0Core* c0 = core;
  if (kind) {
    CortexM33Core_reset(c33, true); r = c33->regs->r; cy = &c33->cycles; waiting = &c33->waiting;
    M33Registers_reset(c33->regs); memcpy(c33->regs->s, start_floats, 128); c33->regs->fpscr = start_fpscr; ((M33CoreState*)CortexM33Core_ppb(c33))->cpacr |= 0xf00000; memset(c33->fpReady, 0, sizeof c33->fpReady); c33->fpBusyUntil = 0;
    c33->regs->xpsr = 0x01000000 | start_flags; c33->cycles = 1000;
  } else { r = c0->registers; cy = &c0->cycles; waiting = &c0->waiting; c0->N = start_flags >> 31; c0->Z = start_flags >> 30 & 1; c0->C = start_flags >> 29 & 1; c0->V = start_flags >> 28 & 1; c0->PM = 0; c0->IPSR = 0; c0->currentMode = 0; c0->cycles = 1000; c0->eventRegistered = 0; c0->interruptsUpdated = 0; }
  memcpy(r, start_regs, 64); r[15] = CODE; *waiting = false;
  if (kind) c33->regs->msp = r[13];
  last_address = 0;
  if (setjmp(stopped)) { s.stop = true; return s; }
  int64_t begin = *cy;
  if (fast) {
    sides[0] = (Side){ .last = &nothing }; synced = begin; deadline = begin + 400;
    for (int i = 0; i < 400 && !*waiting; i++) {
      int64_t to = trace ? *cy + 1 : begin + 400; leave = 0;
      if (trace) printf("  ours   %08x %04x cycle %lld flags %08x\n", r[15], *(uint16_t*)(mem + (r[15] & 0xffffff)), (long long)(*cy - begin), kind ? c33->regs->xpsr : 0);
      if (kind) run_m33(c33, to); else run_m0(c0, to); if (*cy > begin + 400) break; }
  } else for (int i = 0; i < 400 && !*waiting && *cy <= begin + 400; i++) {
    if (trace) printf("  theirs %08x %04x cycle %lld flags %08x\n", r[15], *(uint16_t*)(mem + (r[15] & 0xffffff)), (long long)(*cy - begin), kind ? c33->regs->xpsr : 0);
    if (kind) CortexM33Core_executeInstruction(c33); else CortexM0Core_executeInstruction(c0);
  }
  if (!*waiting) { s.stop = true; return s; }
  memcpy(s.r, r, 64);
  s.flags = kind ? c33->regs->xpsr : (uint32_t)c0->N << 31 | (uint32_t)c0->Z << 30 | (uint32_t)c0->C << 29 | (uint32_t)c0->V << 28;
  s.cycles = *cy - begin;
  if (kind) for (int i = 0; i < 32; i++) s.sum = s.sum * 31 + c33->regs->s[i] + (i ? 0 : c33->regs->fpscr);
  for (int i = 0; i < 1024; i++) s.sum = s.sum * 31 + ((uint64_t*)(mem + (DATA - 0x20000000) - 4096))[i];
  for (int i = 0; i < sizeof code / 8; i++) s.sum = s.sum * 31 + ((uint64_t*)(mem + CODE - 0x20000000))[i];
  return s;
}

int main(int argc, char** argv) {
  create(atoi(argv[1])); long n = atol(argv[2]); long first = argc > 3 ? atol(argv[3]) : 1; trace = argc > 4;
  RP2040* A = 0; RP2350* B = 0;
  if (kind) { RP2350Options o = { .coreArch = "arm" }; B = RP2350_new(&o); } else { RP2040Options o = { 0 }; A = RP2040_new(&o); }
  uint8_t* other = kind ? B->flash : A->flash;
  seed = 88172645463325252ull; for (int i = 0; i < 65536; i++) flash[i] = other[i] = rnd();
  long bad = 0, stops = 0, io = 0; int64_t all = 0, slow = 0;
  for (long k = first; k < first + n; k++) {
    seed = k * 0x9E3779B97F4A7C15ull | 1; for (int i = 0; i < 4; i++) rnd();
    floats = kind && rnd() % 3 == 0; int length = 2 + rnd() % 16, at = 0, block = 0; bool m33 = kind; // block: how many instructions the IT block still has
    while (at < length) {
      if (block) block--;
      if (m33 && rnd() % 2) { uint32_t w; do w = wide(); while ((block && ((w >> 27 == 0x1e && w & 0x8000) || w >> 25 == 0x7f)) || (w >> 25 == 0x7c && (w >> 12 & 15) == 15)); /* no jump inside an IT block; the emulator takes PLD for a jump */ code[at++] = w >> 16; code[at++] = w; }
      else if (m33 && !block && rnd() % 12 == 0) { uint32_t mask = 1 + rnd() % 15; code[at++] = 0xbf00 | ((rnd() % 14) << 4) | mask; block = 5 - __builtin_ctz(mask); }
      else {
        uint32_t c; do c = rnd() & 0xffff; while (c >= 0xe800 || c >> 8 == 0xbe || c >> 8 == 0xdf || c >> 8 == 0xde || (c >> 8 == 0xbf && c != 0xbf00) || (c >> 11 == 0x1c && (c & 0x7f0)) || (c >> 8 == 0xb6) || (c >> 12 == 13 && (c & 0xf0)) || (c >> 8 == 0x47) || (block && (c >> 12 == 13 || c >> 11 == 0x1c || (c & 0xf500) == 0xb100)));
        code[at++] = c;
      }
    }
    for (; at < 40; at++) code[at] = 0xbf30; // WFI: the end
    for (; at < 1024; at++) code[at] = rnd();
    for (int i = 0; i < 2048; i++) ((uint32_t*)data)[i] = rnd();
    for (int i = 0; i < 15; i++) start_regs[i] = rnd() % 3 ? DATA + (rnd() & 0xfc) + (rnd() % 8 == 0 && kind ? rnd() & 3 : 0) : rnd() % 3 ? rnd() & 63 : rnd() << 8 ^ rnd();
    for (int i = 0; i < 32; i++) { float f = (int)(rnd() % 2000) / (float)(1 + rnd() % 64) - 9; memcpy(&start_floats[i], &f, 4); if (rnd() % 6 == 0) start_floats[i] = rnd() % 3 ? rnd() << 8 ^ rnd() : (rnd() & 0x80000000) | (rnd() & 1 ? 0x7f800000 : 0); }
    start_fpscr = rnd() % 3 ? 0x10 : rnd() % 4 ? 0 : (rnd() & 7) << 22;
    start_regs[13] = DATA + 0x100; start_flags = rnd() & 0xf0000000;
    State y = one(true, a, b, length); bool touched = last_address; State x = !kind && y.stop ? y : one(false, A, B, length); // the emulator lets an RP2040 write into its ROM, we do not
    if (x.stop || y.stop) { stops++; memcpy(kind ? B->sram : A->sram, ram, ram_size); // a stopped program leaves half of its work
      if (x.stop != y.stop) {
      bad++; if (bad < 6) printf("program %ld: only one of them stopped (theirs %d, ours %d)", k, x.stop, y.stop); if (bad < 6) { for (int i = 0; i < length + 1; i++) printf(" %04x", code[i]); for (int i = 0; i < 15; i++) printf(" r%d=%x", i, start_regs[i]); printf("\n"); } } continue; }
    if (touched) { io++; continue; } // a timer or another peripheral: the two chips are not at the same time
    all += x.cycles;
    if (memcmp(x.r, y.r, 64) || x.flags != y.flags || x.cycles != y.cycles || x.sum != y.sum) {
      if (++bad < 8) {
        printf("program %ld:", k); for (int i = 0; i < length + 1; i++) printf(" %04x", code[i]);
        printf("\n  cycles %lld %lld  flags %08x %08x  memory %s ", (long long)x.cycles, (long long)y.cycles, x.flags, y.flags, x.sum == y.sum ? "same" : "different");
        for (int i = 0; i < 16; i++) if (x.r[i] != y.r[i]) printf(" r%d %08x %08x (was %08x)", i, x.r[i], y.r[i], start_regs[i]);
        printf("\n "); for (int i = 0; i < 16; i++) printf(" %x", start_regs[i]); printf("\n");
        // which instruction is it? The same program, cut off after 1, 2, 3 ... halfwords
        uint16_t whole[40]; memcpy(whole, code, sizeof whole);
        for (int cut = 1; cut <= length + 1; cut++) {
          for (int i = 0; i < 40; i++) code[i] = i < cut ? whole[i] : 0xbf30;
          State y = one(true, a, b, length), x = one(false, A, B, length);
          if (x.stop || y.stop || (!memcmp(x.r, y.r, 64) && x.flags == y.flags && x.cycles == y.cycles)) continue;
          printf("  first at halfword %d: cycles %lld %lld flags %08x %08x\n", cut, (long long)x.cycles, (long long)y.cycles, x.flags, y.flags); break;
        }
      }
    }
  }
  printf("%s: %ld programs, %ld stopped at a wrong address, %ld with a peripheral, %lld cycles, %ld different\n", kind ? "RP2350" : "RP2040", n, stops, io, (long long)all, bad);
  return bad != 0;
}
