// The processor of the RA4M1: a Cortex-M4 with FPU. The instructions are decoded by the file of the Pico chips (../pico/decode.h), because the
// Cortex-M33 has the same ones. This file runs them, with the times of the Cortex-M4 (from Arm's technical reference manual, r0p1).
// What is rare is in slow.h, interrupts are in nvic.h.
#define FLASH_AT 0u
#define FLASH_BYTES 0x40000u
#define RAM_BYTES 0x8000u
static uint8_t flash[FLASH_BYTES] __attribute__((aligned(8))), ram[RAM_BYTES] __attribute__((aligned(8)));
static uint8_t* const rom = 0; static const uint32_t ram_size = RAM_BYTES, rom_size = 0;
#include "../pico/decode.h"
// The Cortex-M4 has other rules for waiting than the Cortex-M33, so it does not need these two
static int32_t loadUseStall(int32_t a, int32_t b, bool wide, int32_t r) { return 0; }
static bool setsFlags16(int32_t a) { return false; }

#define WATCHED ROM_CALL                    // the worker wants to know when the program comes here
typedef struct {
  uint32_t r[16], s[32];
  uint32_t nr, zr, c, v, q, ge;          // the flags: N is bit 31 of nr, Z means that zr is 0
  uint32_t it, ipsr, primask, basepri, faultmask, control, fpscr;
  uint32_t other_sp;                      // the stack pointer that is not in r[13] now
  int64_t cycles;
  bool event, asleep, open;               // open: LDREX was here, and STREX may write
  bool fpu;                               // the program has switched on the FPU
} Core;
static Core m;
/** Set when the core has to stop soon: an interrupt, a fault, a new alarm, a reset. */
static bool attention;
enum { NO_FAULT, BUS_ERROR, BAD_INSTRUCTION, BAD_STATE, NO_FPU, UNALIGNED_ACCESS, DIVIDED_BY_ZERO, STOPPED };
static int fault; static uint32_t fault_pc, fault_at;
static void set_fault(int what, uint32_t pc, uint32_t at) { if (fault) return; fault = what; fault_pc = pc; fault_at = at; attention = true; }

static uint32_t io_read(uint32_t at, int size);
static void io_write(uint32_t at, uint32_t value, int size);
static uint32_t rare(uint32_t pc);        // does one instruction, and returns the address of the next one
static uint32_t watched_call(uint32_t pc);
/** How many cycles more an access to a peripheral needs: most of them hang on a bus with half the speed of the processor. IO_WAIT is measured, not read
 *  from the manual: pulseIn() of the Arduino package counts turns of a loop that reads a port, and its makers found 18 cycles for a turn on the real board. */
static inline int io_cycles(uint32_t at, bool write) { return at >= 0xe0000000u ? 0 : write ? 1 : at - 0x40040000u < 0x38000 || at - 0x40080000u < 0x20000 ? IO_WAIT : 3; }

/** Decodes the instruction at pc. An IT block is decoded as a whole, also over the end of a page. */
static void decode_block(uint32_t at, uint32_t it) {
  for (; it; it = next_it(it)) {
    Entry* p = page_of(at); if (!p) return;
    at += 2 * decode_one(p + 1 + ((at & (PAGE - 1)) >> 1), at, it, false);
  }
}
static void decode_at(Entry* e, uint32_t pc) {
  decode_one(e, pc, 0, false);
  if (UNLIKELY(is_watched(pc))) { e->op2 = e->op; e->op = WATCHED; return; }
  uint32_t a = code16(pc);
  if (a >> 8 != 0xbf || !(a & 15)) return;
  decode_block(pc + 2, a & 255);
  SET(IT, 0, 0, 0, a & 255, 0);
}
static inline bool condition(int k, uint32_t nr, uint32_t zr, uint32_t c, uint32_t v) {
  bool n = nr >> 31, yes;
  switch (k >> 1) { case 0: yes = !zr; break; case 1: yes = c; break; case 2: yes = n; break; case 3: yes = v; break; case 4: yes = c && zr; break; case 5: yes = n == v; break; case 6: yes = zr && n == v; break; default: return true; }
  return yes != (k & 1);
}
#define DIVIDE_TIME(a, b) ({ uint32_t a_ = (a), b_ = (b); int k_ = b_ && a_ ? __builtin_clz(b_) - __builtin_clz(a_) : -1; k_ < 0 ? 1 : 3 + k_ / 4; }) // 2 to 12 cycles

#define IN_RAM(a, size) ((a) - 0x20000000u <= RAM_BYTES - (size))
#define IN_FLASH(a, size) ((a) <= FLASH_BYTES - (size))
/** Runs until this cycle, or until something needs attention. */
static NOINLINE void run_core(int64_t limit) {
  uint32_t* const r = m.r;
  Entry *u = 0, *pg = 0, *loaded = 0;     // loaded: the instruction behind a load. When it loads too, it does not wait
  uint32_t base = 1, npc = r[15], nr = m.nr, zr = m.zr, c = m.c, v = m.v;
  int64_t cy = m.cycles;
#define LEN (1 + (u->attr >> 24 & 1))
#define PC (base + (uint32_t)((u - pg - 1) << 1))
#ifdef CORE_ONLY                           // the test in test/same.c can stop after every instruction
#define NEXT { u += LEN; if (one_step) goto out; continue; }
#define ONE_STEP if (one_step) goto save;
#else
#define ONE_STEP
#define NEXT { u += LEN; continue; }
#endif
#define GO(to) { npc = (to); cy++; if ((npc ^ base) >> 12) goto far; ONE_STEP u = pg + 1 + ((npc & (PAGE - 1)) >> 1); if (cy >= limit || attention) goto out; continue; }
#define GO_TO_REGISTER(to_) { uint32_t to = (to_); if (UNLIKELY(to >> 28 == 15 && m.ipsr)) { npc = to; goto back; } if (UNLIKELY(!(to & 1))) { npc = PC; r[15] = to; set_fault(BAD_STATE, to, 0); npc = to; goto save; } cy++; GO(to & ~1u) }
#define NZ(x) (nr = zr = (x))
#define PUT_FLAGS (m.nr = nr, m.zr = zr, m.c = c, m.v = v)
#define GET_FLAGS (nr = m.nr, zr = m.zr, c = m.c, v = m.v)
#define READ(to, a, type, size) { uint32_t a_ = (a); \
    if (LIKELY(IN_RAM(a_, size))) to = *(type UNALIGNED*)(ram + (a_ - 0x20000000u)); \
    else if (IN_FLASH(a_, size)) to = *(type UNALIGNED*)(flash + a_); \
    else { m.cycles = cy; r[15] = PC; to = (type)io_read(a_, size); cy += io_cycles(a_, false); } }
#define WRITE(a, value, type, size) { uint32_t a_ = (a), v_ = (value); \
    if (LIKELY(IN_RAM(a_, size))) { *(type UNALIGNED*)(ram + (a_ - 0x20000000u)) = (type)v_; if (UNLIKELY(ram_pages[(a_ - 0x20000000u) >> 12] != 0)) forget_ram(a_ - 0x20000000u, size); } \
    else { m.cycles = cy; r[15] = PC; io_write(a_, v_, size); cy += io_cycles(a_, true); } }
#define DONE_IO { if (UNLIKELY(attention)) { u += LEN; goto out; } NEXT }
#define LOADED { cy += u != loaded; loaded = u + LEN; }
  if (m.it) { Entry* p = page_of(npc); if (!p) goto slow_here; Entry* e = p + 1 + ((npc & (PAGE - 1)) >> 1); if (e->op != COND || e->it != m.it) decode_block(npc, m.it); m.it = 0; } // an interrupt came between two instructions of an IT block
far: // to another page
  pg = page_of(npc);
  if (UNLIKELY(!pg)) { set_fault(BUS_ERROR, npc, npc); u = 0; goto save; }
  base = npc & ~(uint32_t)(PAGE - 1); u = pg + 1 + ((npc & (PAGE - 1)) >> 1);
  if (cy >= limit || attention) goto out;

  for (;;) {
    int op = u->op;
    cy++;
  again:
    switch (op) {
      case DECODE: decode_at(u, PC); cy--; continue;
      case PAGE_END: cy--; npc = PC; loaded = 0; goto far;
      case SLOW: goto slow;
      case WATCHED: {
        npc = PC; PUT_FLAGS; r[15] = npc; m.cycles = cy;
        uint32_t to = watched_call(npc);
        GET_FLAGS; cy = m.cycles;
        if (to) { loaded = 0; GO(to & ~1u) }
        op = u->op2; goto again;
      }
      case COND: {
        if (!condition(u->it >> 4, nr, zr, c, v)) NEXT
        op = u->op2; goto again;
      }
      case IT: case NOP: case WAIT_1: NEXT
      case WAIT_2: cy += 3; NEXT                 // DMB, DSB, ISB
      case SEND_EVENT: m.event = true; NEXT
      case WAIT_EVENT: if (!m.event) { m.asleep = true; attention = true; u++; goto out; } m.event = false; NEXT
      case LOCK_LOAD: {
        uint32_t at = r[u->n] + u->imm - 0x20000000u; int size = u->sh;
        if (at > RAM_BYTES - 4 || at & ((1u << size) - 1)) goto slow;
        r[u->d] = size == 0 ? ram[at] : size == 1 ? *(uint16_t*)(ram + at) : *(uint32_t*)(ram + at);
        if (u->m) m.open = true;
        cy++; NEXT
      }
      case LOCK_STORE: {
        uint32_t at = r[u->n] + u->imm - 0x20000000u, x = r[u->d]; int size = u->sh;
        if (at > RAM_BYTES - 4 || at & ((1u << size) - 1)) goto slow;
        cy++;
        if (u->m != NONE) { bool open = m.open; m.open = false; r[u->m] = !open; if (!open) NEXT }
        if (size == 0) ram[at] = x; else if (size == 1) *(uint16_t*)(ram + at) = x; else *(uint32_t*)(ram + at) = x;
        if (UNLIKELY(ram_pages[at >> 12] != 0)) forget_ram(at, 1 << size);
        NEXT
      }
      case CPSID: m.primask = 1; NEXT
      case CPSIE: m.primask = 0; attention = true; DONE_IO
      case PRIMASK_SET: m.primask = r[u->n] & 1; if (!m.primask) attention = true; cy++; DONE_IO
      case PRIMASK: r[u->d] = m.primask; cy++; NEXT

      // Arithmetic
#define SHIFTED(x) ({ uint32_t x_ = (x), s_ = u->sh; u->imm == 0 ? x_ << s_ : u->imm == 1 ? x_ >> s_ : u->imm == 2 ? (uint32_t)((int32_t)x_ >> s_) : x_ >> s_ | x_ << (32 - s_); })
#define THREE(name, what) \
      case name##_I: { uint32_t a = r[u->n], b = u->imm; r[u->d] = (what); NEXT } \
      case name##_R: { uint32_t a = r[u->n], b = r[u->m] << u->sh; r[u->d] = (what); NEXT } \
      case name##_H: { uint32_t a = r[u->n], b = SHIFTED(r[u->m]); r[u->d] = (what); NEXT }
      THREE(ADD, a + b) THREE(SUB, a - b) THREE(RSB, b - a) THREE(ADC, a + b + c) THREE(SBC, a - b - !c)
      THREE(AND, a & b) THREE(ORR, a | b) THREE(EOR, a ^ b) THREE(BIC, a & ~b) THREE(ORN, a | ~b)
      case MVN_R: r[u->d] = ~(r[u->m] << u->sh); NEXT
      case MVN_H: r[u->d] = ~SHIFTED(r[u->m]); NEXT
#define SUM(a, b, carry) uint32_t a_ = (a), b_ = (b); uint64_t s_ = (uint64_t)a_ + b_ + (carry); uint32_t y = (uint32_t)s_; NZ(y); c = (uint32_t)(s_ >> 32); v = (~(a_ ^ b_) & (a_ ^ y)) >> 31
#define DIFF(a, b) uint32_t a_ = (a), b_ = (b), y = a_ - b_; NZ(y); c = a_ >= b_; v = ((a_ ^ b_) & (a_ ^ y)) >> 31
      case ADD_IS: { SUM(r[u->n], u->imm, 0); r[u->d] = y; NEXT }
      case ADD_RS: { SUM(r[u->n], r[u->m], 0); r[u->d] = y; NEXT }
      case ADD_HS: { SUM(r[u->n], SHIFTED(r[u->m]), 0); r[u->d] = y; NEXT }
      case SUB_HS: { DIFF(r[u->n], SHIFTED(r[u->m])); r[u->d] = y; NEXT }
      case CMP_H: { DIFF(r[u->n], SHIFTED(r[u->m])); NEXT }
      case ADC_IS: { SUM(r[u->n], u->imm, c); r[u->d] = y; NEXT }
      case ADC_RS: { SUM(r[u->n], r[u->m], c); r[u->d] = y; NEXT }
      case SBC_IS: { SUM(r[u->n], ~u->imm, c); r[u->d] = y; NEXT }
      case SBC_RS: { SUM(r[u->n], ~r[u->m], c); r[u->d] = y; NEXT }
      case SUB_IS: { DIFF(r[u->n], u->imm); r[u->d] = y; NEXT }
      case SUB_RS: { DIFF(r[u->n], r[u->m]); r[u->d] = y; NEXT }
      case RSB_IS: { DIFF(u->imm, r[u->n]); r[u->d] = y; NEXT }
      case RSB_RS: { DIFF(r[u->m], r[u->n]); r[u->d] = y; NEXT }
      case CMP_I: { DIFF(r[u->n], u->imm); NEXT }
      case CMP_R: { DIFF(r[u->n], r[u->m]); NEXT }
      case CMN_I: { SUM(r[u->n], u->imm, 0); NEXT }
      case CMN_R: { SUM(r[u->n], r[u->m], 0); NEXT }
#define CARRY if (u->sh) c = u->sh - 1
      case AND_IS: r[u->d] = NZ(r[u->n] & u->imm); CARRY; NEXT
      case ORR_IS: r[u->d] = NZ(r[u->n] | u->imm); CARRY; NEXT
      case EOR_IS: r[u->d] = NZ(r[u->n] ^ u->imm); CARRY; NEXT
      case BIC_IS: r[u->d] = NZ(r[u->n] & ~u->imm); CARRY; NEXT
      case TST_I: NZ(r[u->n] & u->imm); CARRY; NEXT
      case AND_RS: r[u->d] = NZ(r[u->n] & r[u->m]); NEXT
      case ORR_RS: r[u->d] = NZ(r[u->n] | r[u->m]); NEXT
      case EOR_RS: r[u->d] = NZ(r[u->n] ^ r[u->m]); NEXT
      case BIC_RS: r[u->d] = NZ(r[u->n] & ~r[u->m]); NEXT
      case MVN_RS: r[u->d] = NZ(~r[u->m]); NEXT
      case TST_R: NZ(r[u->n] & r[u->m]); NEXT
      case MOV_I: r[u->d] = u->imm; NEXT
      case MOV_IS: r[u->d] = NZ(u->imm); CARRY; NEXT
      case MOV_R: r[u->d] = r[u->m]; NEXT
      case MOV_RS: r[u->d] = NZ(r[u->m]); NEXT
      case MOV_SP: r[13] = r[u->m] & ~3u; NEXT
      case MOVT: r[u->d] = (r[u->d] & 0xffff) | u->imm; NEXT
      case LSL_I: r[u->d] = r[u->m] << u->sh; NEXT
      case LSR_I: r[u->d] = r[u->m] >> u->sh; NEXT
      case ASR_I: r[u->d] = (uint32_t)((int32_t)r[u->m] >> u->sh); NEXT
      case ROR_I: { uint32_t x = r[u->m]; r[u->d] = x >> u->sh | x << (32 - u->sh); NEXT }
      case LSL_IS: { uint32_t x = r[u->m]; c = x >> (32 - u->sh) & 1; r[u->d] = NZ(x << u->sh); NEXT }
      case LSR_IS: { uint32_t x = r[u->m]; c = x >> (u->sh - 1) & 1; r[u->d] = NZ(x >> u->sh); NEXT }
      case ASR_IS: { uint32_t x = r[u->m]; c = x >> (u->sh - 1) & 1; r[u->d] = NZ((uint32_t)((int32_t)x >> u->sh)); NEXT }
      case ROR_IS: { uint32_t x = r[u->m]; x = x >> u->sh | x << (32 - u->sh); c = x >> 31; r[u->d] = NZ(x); NEXT }
      case LSL_R: { uint32_t s = r[u->m] & 255; r[u->d] = s < 32 ? r[u->n] << s : 0; NEXT }
      case LSR_R: { uint32_t s = r[u->m] & 255; r[u->d] = s < 32 ? r[u->n] >> s : 0; NEXT }
      case ASR_R: { uint32_t s = r[u->m] & 255; r[u->d] = (uint32_t)((int32_t)r[u->n] >> (s < 32 ? s : 31)); NEXT }
      case ROR_R: { uint32_t s = r[u->m] & 31, x = r[u->n]; r[u->d] = s ? x >> s | x << (32 - s) : x; NEXT }
      case LSL_RS: { uint32_t s = r[u->m] & 255, x = r[u->n]; if (s) { c = s <= 32 ? x >> (32 - s) & 1 : 0; x = s < 32 ? x << s : 0; } r[u->d] = NZ(x); NEXT }
      case LSR_RS: { uint32_t s = r[u->m] & 255, x = r[u->n]; if (s) { c = s <= 32 ? x >> (s - 1) & 1 : 0; x = s < 32 ? x >> s : 0; } r[u->d] = NZ(x); NEXT }
      case ASR_RS: { uint32_t s = r[u->m] & 255, x = r[u->n]; if (s) { if (s > 31) { x = (uint32_t)((int32_t)x >> 31); c = x & 1; } else { c = x >> (s - 1) & 1; x = (uint32_t)((int32_t)x >> s); } } r[u->d] = NZ(x); NEXT }
      case ROR_RS: { uint32_t s = r[u->m] & 255, x = r[u->n]; if (s) { s &= 31; if (s) x = x >> s | x << (32 - s); c = x >> 31; } r[u->d] = NZ(x); NEXT }
      case SXTB: r[u->d] = (uint32_t)(int32_t)(int8_t)r[u->m]; NEXT
      case SXTH: r[u->d] = (uint32_t)(int32_t)(int16_t)r[u->m]; NEXT
      case UXTB: r[u->d] = r[u->m] & 0xff; NEXT
      case UXTH: r[u->d] = r[u->m] & 0xffff; NEXT
      case REV: r[u->d] = __builtin_bswap32(r[u->m]); NEXT
      case REV16: { uint32_t x = __builtin_bswap32(r[u->m]); r[u->d] = x >> 16 | x << 16; NEXT }
      case REVSH: r[u->d] = (uint32_t)(int32_t)(int16_t)__builtin_bswap16((uint16_t)r[u->m]); NEXT
      case CLZ: { uint32_t x = r[u->m]; r[u->d] = x ? __builtin_clz(x) : 32; NEXT }
      case RBIT: r[u->d] = __builtin_bitreverse32(r[u->m]); NEXT
      case UBFX: r[u->d] = r[u->n] >> u->imm << u->sh >> u->sh; NEXT
      case SBFX: r[u->d] = (uint32_t)((int32_t)(r[u->n] >> u->imm << u->sh) >> u->sh); NEXT
      case BFI: r[u->d] = (r[u->d] & ~u->imm) | (u->n == NONE ? 0 : (r[u->n] << u->sh) & u->imm); NEXT
      case MUL_S: r[u->d] = NZ(r[u->n] * r[u->m]); NEXT
      case MUL: r[u->d] = r[u->n] * r[u->m]; NEXT
      case MLA: r[u->d] = r[u->sh] + r[u->n] * r[u->m]; NEXT
      case MLS: r[u->d] = r[u->sh] - r[u->n] * r[u->m]; NEXT
#define LONG(x) { uint64_t y = (x); r[u->d] = (uint32_t)y; r[u->sh] = (uint32_t)(y >> 32); NEXT }
      case UMULL: LONG((uint64_t)r[u->n] * r[u->m])
      case SMULL: LONG((uint64_t)((int64_t)(int32_t)r[u->n] * (int32_t)r[u->m]))
      case UMLAL: LONG(((uint64_t)r[u->sh] << 32 | r[u->d]) + (uint64_t)r[u->n] * r[u->m])
      case SMLAL: LONG(((uint64_t)r[u->sh] << 32 | r[u->d]) + (uint64_t)((int64_t)(int32_t)r[u->n] * (int32_t)r[u->m]))
#define NO_ZERO(b) if (UNLIKELY(!(b)) && zero_stops) { npc = PC; set_fault(DIVIDED_BY_ZERO, npc, 0); goto save; }
      case UDIV: { uint32_t a = r[u->n], b = r[u->m]; NO_ZERO(b) r[u->d] = b ? a / b : 0; cy += DIVIDE_TIME(a, b); NEXT }
      case SDIV: { uint32_t a = r[u->n], b = r[u->m]; NO_ZERO(b) r[u->d] = !b ? 0 : b == ~0u ? -a : (uint32_t)((int32_t)a / (int32_t)b); cy += DIVIDE_TIME((int32_t)a < 0 ? -a : a, (int32_t)b < 0 ? -b : b); NEXT }

      // Memory
      case LDR_C: r[u->d] = u->imm; LOADED NEXT
      case LDR_A: { uint32_t x; READ(x, u->imm, uint32_t, 4) r[u->d] = x; LOADED DONE_IO }
#define LOAD_OP(name, type, size, sign) \
      case name##_I: { sign x; READ(x, r[u->n] + u->imm, type, size) r[u->d] = (uint32_t)x; LOADED DONE_IO } \
      case name##_X: { sign x; READ(x, r[u->n] + (r[u->m] << u->sh), type, size) r[u->d] = (uint32_t)x; LOADED DONE_IO }
      LOAD_OP(LDR, uint32_t, 4, uint32_t) LOAD_OP(LDRB, uint8_t, 1, uint32_t) LOAD_OP(LDRH, uint16_t, 2, uint32_t) LOAD_OP(LDRSB, int8_t, 1, int32_t) LOAD_OP(LDRSH, int16_t, 2, int32_t)
#define STORE_OP(name, type, size) \
      case name##_I: { WRITE(r[u->n] + u->imm, r[u->d], type, size) DONE_IO } \
      case name##_X: { WRITE(r[u->n] + (r[u->m] << u->sh), r[u->d], type, size) DONE_IO }
      STORE_OP(STR, uint32_t, 4) STORE_OP(STRB, uint8_t, 1) STORE_OP(STRH, uint16_t, 2)
      case LDM: { // and POP
        uint32_t list = u->imm, k = __builtin_popcount(list) * 4, at = r[u->n] - (u->m ? k : 0); uint8_t* p;
        if (at & 3) goto slow;
        if (IN_RAM(at, k)) p = ram + (at - 0x20000000u); else if (IN_FLASH(at, k)) p = flash + at; else goto slow;
        if (u->d) r[u->n] = u->m ? at : at + k;
        for (uint32_t rest = list & 0x7fff; rest; rest &= rest - 1, p += 4) r[__builtin_ctz(rest)] = *(uint32_t*)p;
        cy += k >> 2;
        if (list & 0x8000) GO_TO_REGISTER(*(uint32_t*)p)
        NEXT
      }
      case STM: { // and PUSH
        uint32_t list = u->imm, k = __builtin_popcount(list) * 4, at = r[u->n] - (u->m ? k : 0), o = at - 0x20000000u;
        if (!IN_RAM(at, k) || at & 3) goto slow;
        uint8_t* p = ram + o;
        for (uint32_t rest = list; rest; rest &= rest - 1, p += 4) *(uint32_t*)p = r[__builtin_ctz(rest)];
        if (u->d) r[u->n] = u->m ? at : at + k;
        cy += k >> 2;
        if (UNLIKELY(ram_pages[o >> 12] || ram_pages[(o + k - 1) >> 12])) forget_ram(o, k);
        NEXT
      }
      case MOVE_WB: { // the address register moves along
        uint32_t at = r[u->n], to = at + u->imm; if (!u->m) at = to;
        if (!IN_RAM(at, 4) && !(u->sh < 5 && IN_FLASH(at, 4))) goto slow;
        uint8_t* p = at < FLASH_BYTES ? flash + at : ram + (at - 0x20000000u);
        switch (u->sh) {
          case 0: r[u->d] = *(uint32_t UNALIGNED*)p; break; case 1: r[u->d] = *p; break; case 2: r[u->d] = *(uint16_t UNALIGNED*)p; break;
          case 3: r[u->d] = (uint32_t)(int32_t)*(int8_t*)p; break; case 4: r[u->d] = (uint32_t)(int32_t)*(int16_t UNALIGNED*)p; break;
          case 5: *(uint32_t UNALIGNED*)p = r[u->d]; break; case 6: *p = (uint8_t)r[u->d]; break; case 7: *(uint16_t UNALIGNED*)p = (uint16_t)r[u->d]; break;
        }
        r[u->n] = to;
        if (u->sh < 5) LOADED else if (UNLIKELY(ram_pages[(at - 0x20000000u) >> 12] != 0)) forget_ram(at - 0x20000000u, 4);
        NEXT
      }
      case LDRD: case STRD: {
        uint32_t at = r[u->n], to = at + u->imm; if (u->sh & 1) at = to;
        bool load = op == LDRD;
        if ((!IN_RAM(at, 8) && !(load && IN_FLASH(at, 8))) || at & 3) goto slow;
        uint32_t* p = (uint32_t*)(at < FLASH_BYTES ? flash + at : ram + (at - 0x20000000u));
        if (load) { uint32_t x = p[0], y = p[1]; r[u->d] = x; r[u->m] = y; }
        else { p[0] = r[u->d]; p[1] = r[u->m]; if (UNLIKELY(ram_pages[(at - 0x20000000u) >> 12] != 0)) forget_ram(at - 0x20000000u, 8); }
        if (u->sh & 2) r[u->n] = to;
        cy += 2; NEXT
      }
      case TBB: case TBH: {
        uint32_t at = (u->n == 15 ? u->imm : r[u->n]) + (op == TBH ? r[u->m] << 1 : r[u->m]), k;
        if (IN_FLASH(at, 2)) k = op == TBH ? *(uint16_t UNALIGNED*)(flash + at) : flash[at];
        else if (IN_RAM(at, 2)) k = op == TBH ? *(uint16_t UNALIGNED*)(ram + (at - 0x20000000u)) : ram[at - 0x20000000u];
        else goto slow;
        cy += 2; GO(u->imm + 2 * k)
      }

      // Jumps
#define JUMP_IF(name, yes) case name: if (yes) GO(u->imm) NEXT
      JUMP_IF(BEQ, !zr) JUMP_IF(BNE, zr) JUMP_IF(BCS, c) JUMP_IF(BCC, !c) JUMP_IF(BMI, nr >> 31) JUMP_IF(BPL, !(nr >> 31)) JUMP_IF(BVS, v) JUMP_IF(BVC, !v)
      JUMP_IF(BHI, c && zr) JUMP_IF(BLS, !c || !zr) JUMP_IF(BGE, nr >> 31 == v) JUMP_IF(BLT, nr >> 31 != v) JUMP_IF(BGT, zr && nr >> 31 == v) JUMP_IF(BLE, !zr || nr >> 31 != v)
      case B: case B_W: GO(u->imm)
      case BX: if (UNLIKELY(u->sh)) { cy++; GO(r[u->m] & ~1u) } GO_TO_REGISTER(r[u->m])    // sh: it was MOV PC, which does not look at bit 0
      case BL_REG: { uint32_t to = r[u->m]; r[14] = u->imm; if (UNLIKELY(!(to & 1))) { npc = PC; set_fault(BAD_STATE, to, 0); npc = to; goto save; } cy++; GO(to & ~1u) }
      case BL: r[14] = (PC + 4) | 1; GO(u->imm)
      case B_COND_W: if (condition(u->d, nr, zr, c, v)) GO(u->imm) NEXT
      case CBZ: if (!r[u->n]) GO(u->imm) NEXT
      case CBNZ: if (r[u->n]) GO(u->imm) NEXT
      case JUMP_AT: { uint32_t to; READ(to, u->imm, uint32_t, 4) cy++; GO_TO_REGISTER(to) }

      // The FPU, numbers of 32 bits
#define FP { if (UNLIKELY(!m.fpu)) { npc = PC; set_fault(NO_FPU, npc, 0); goto save; } m.control |= 4; }
#define F(x) (*(float*)&m.s[x])
      case FP_MATH: { FP float p = F(u->n), q = F(u->m); switch (u->sh) { case 0: p += q; break; case 1: p -= q; break; case 2: p *= q; break; default: p /= q; cy += 13; } F(u->d) = tidy(p); NEXT }
      case FP_MOVE: { FP uint32_t x = m.s[u->m]; m.s[u->d] = u->sh == 0 ? x : u->sh == 1 ? x & 0x7fffffff : x ^ 0x80000000; NEXT }
      case FP_IN: FP m.s[u->n] = r[u->d]; NEXT
      case FP_OUT: FP r[u->d] = m.s[u->n]; NEXT
      case FP_LOAD: { FP uint32_t at = r[u->n] + u->imm, x; if (at & 3) goto slow; READ(x, at, uint32_t, 4) m.s[u->d] = x; LOADED DONE_IO }
      case FP_LOAD_A: { FP uint32_t x; READ(x, u->imm, uint32_t, 4) m.s[u->d] = x; LOADED DONE_IO }
      case FP_STORE: { FP uint32_t at = r[u->n] + u->imm; if (at & 3) goto slow; WRITE(at, m.s[u->d], uint32_t, 4) cy++; DONE_IO }
      case FP_CMP: { FP float p = F(u->d), q = F(u->m); m.fpscr = (m.fpscr & 0x0fffffff) | (p < q ? 8u : p > q ? 2u : p == q ? 6u : 3u) << 28; NEXT }
      case FP_FLAGS: { FP uint32_t x = m.fpscr; nr = x; zr = !(x >> 30 & 1); c = x >> 29 & 1; v = x >> 28 & 1; NEXT }
      default: goto slow;                         // FP_ANY too
    }
  }

slow: { // one rare instruction
    npc = PC;
    PUT_FLAGS; r[15] = npc; m.cycles = cy;
    npc = rare(npc);
    GET_FLAGS; cy = m.cycles; loaded = 0;
    if (npc >> 28 == 15 && m.ipsr) goto back;
    u = 0;
    if (attention || cy >= limit) goto save;
#ifdef CORE_ONLY
    if (one_step) goto save;
#endif
    goto far;
  }
back: // the end of an interrupt: npc is EXC_RETURN
  PUT_FLAGS; m.cycles = cy; leave_exception(npc); return;
slow_here: set_fault(BUS_ERROR, npc, npc); u = 0; goto save;
out:
  npc = PC;
save:
  { Entry* p = page_of(npc); if (p) { Entry* e = p + 1 + ((npc & (PAGE - 1)) >> 1); if (e->op == COND) m.it = e->it; } }
  PUT_FLAGS; r[15] = npc; m.cycles = cy;
}
