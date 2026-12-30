// The fast core, part 1: instructions are read once and kept in a form that is quick to run.
// Every halfword of the memory gets one entry of 16 bytes. An entry is made when the program comes to it for the first time,
// and it is thrown away when the program writes to that place. All timing rules are the ones of the emulator rp2350js,
// which its makers measured on a real board; `test.mjs` compares this core with theirs, instruction by instruction.

typedef struct {
  uint8_t op, d, n, m;   // what to do, and with which registers
  uint32_t imm;          // a number, an address or a list of registers
  uint32_t attr;         // bits 0 to 15: the registers it reads early enough to wait for them; above: see below
  uint8_t sh, it, op2, x;
} Entry;

enum {
  JUMPED = 1 << 16,   // a wide instruction across two words: one cycle more when the program jumps to it
  BY_LOAD = 1 << 17,   // (only in `late`) the register comes from the memory
  TWICE = 1 << 18,  // a multiplication: waits two cycles for a register from the memory
  WIDE = 1 << 24,   // 32 bits long
  SETS_FLAGS = 1 << 25,  // a short instruction that sets the flags: a conditional jump cannot run together with it
};

#define SHAPES(X) X(I) X(R) X(H)
enum {
  DECODE, PAGE_END, SLOW, COND, ROM_CALL,
  // Arithmetic with a number (I), a register shifted left by 0 to 3 (R), any other shift (H); S sets the flags
  ADD_I, ADD_R, ADD_H, SUB_I, SUB_R, SUB_H, RSB_I, RSB_R, RSB_H, ADC_I, ADC_R, ADC_H, SBC_I, SBC_R, SBC_H,
  AND_I, AND_R, AND_H, ORR_I, ORR_R, ORR_H, EOR_I, EOR_R, EOR_H, BIC_I, BIC_R, BIC_H, ORN_I, ORN_R, ORN_H, MVN_R, MVN_H,
  ADD_IS, ADD_RS, SUB_IS, SUB_RS, RSB_IS, RSB_RS, ADC_IS, ADC_RS, SBC_IS, SBC_RS, AND_IS, AND_RS, ORR_IS, ORR_RS, EOR_IS, EOR_RS, BIC_IS, BIC_RS, MVN_RS,
  CMP_I, CMP_R, CMN_I, CMN_R, TST_I, TST_R,
  MOV_I, MOV_IS, MOV_R, MOV_RS, MOV_SP, MOVT,
  LSL_I, LSR_I, ASR_I, ROR_I, LSL_IS, LSR_IS, ASR_IS, ROR_IS, LSL_R, LSR_R, ASR_R, ROR_R, LSL_RS, LSR_RS, ASR_RS, ROR_RS,
  SXTB, SXTH, UXTB, UXTH, REV, REV16, REVSH, CLZ, RBIT, UBFX, SBFX, BFI,
  MUL, MUL_S, MLA, MLS, UMULL, SMULL, UMLAL, SMLAL, UDIV, SDIV,
  LDR_C, LDR_A, // a constant out of the flash; a word at a fixed address
  LDR_I, LDRB_I, LDRH_I, LDRSB_I, LDRSH_I, STR_I, STRB_I, STRH_I, LDR_X, LDRB_X, LDRH_X, LDRSB_X, LDRSH_X, STR_X, STRB_X, STRH_X, MOVE_WB,
  LDM, STM, LDRD, STRD, TBB, TBH,
  B, BL, B_W, BL_REG, BX, B_COND_W, CBZ, CBNZ,
  BEQ, BNE, BCS, BCC, BMI, BPL, BVS, BVC, BHI, BLS, BGE, BLT, BGT, BLE,
  // The FPU: arithmetic (sh says which), a move between two of its registers, to and from the other registers, the memory, compare, the flags, all others
  FP_MATH, FP_MOVE, FP_IN, FP_OUT, FP_LOAD, FP_LOAD_A, FP_STORE, FP_CMP, FP_FLAGS, FP_ANY, JUMP_AT,
  IT, NOP, WAIT_1, WAIT_2, CPSID, CPSIE, PRIMASK, PRIMASK_SET, SEND_EVENT, WAIT_EVENT,
  LOCK_LOAD, LOCK_STORE, ADD_HS, SUB_HS, CMP_H, // LDREX, LDAEX and their family; arithmetic with a shifted register that sets the flags
};
#define NONE 99 // no register

// Where the flash memory of the chip is, and its size. The chip of the Arduino Uno R4 uses this file too, and its flash is at 0: ../ra4m1/core.h
#ifndef FLASH_AT
#define FLASH_AT 0x10000000u
#define FLASH_BYTES 0x1000000u
#endif

#define PAGE 4096
#define PAGE_ENTRIES (1 + PAGE / 2 + 2) // one in front (the instruction before the page), two behind (the end)
static Entry *flash_pages[4096], *ram_pages[132], *rom_pages[8];

static Entry* new_page(void) {
  Entry* p = calloc(PAGE_ENTRIES, sizeof(Entry));
  for (int i = 0; i < PAGE_ENTRIES; i++) p[i].attr = 0xffff | JUMPED;
  p[PAGE_ENTRIES - 2].op = p[PAGE_ENTRIES - 1].op = PAGE_END;
  return p;
}
/** The decoded page of an address, or nothing when it is no usual place for a program. */
static inline Entry* page_of(uint32_t pc) {
  Entry** slot;
  if (pc - FLASH_AT < FLASH_BYTES) slot = &flash_pages[(pc >> 12) & 4095];
  else if (pc - 0x20000000u < ram_size) slot = &ram_pages[(pc - 0x20000000u) >> 12];
  else if (pc < 0x8000) slot = &rom_pages[pc >> 12];
  else return 0;
  if (!*slot) *slot = new_page();
  return *slot;
}
static void forget(Entry* e) { e->op = DECODE; e->attr = 0xffff | JUMPED | (e->attr & (WIDE | SETS_FLAGS)); }
/** The program (or DMA) wrote to the RAM. */
static void forget_ram(uint32_t at, int length) {
  uint32_t from = at & ~1u;
  for (uint32_t i = from - (at >= 2 ? 2 : 0); i < at + length; i += 2) {
    Entry* p = i < ram_size ? ram_pages[i >> 12] : 0;
    if (!p) continue;
    Entry* e = &p[1 + ((i & (PAGE - 1)) >> 1)];
    if (i >= from || e->attr & WIDE) forget(e); // the halfword before belongs to it only when a long instruction starts there
  }
}
static inline void chip_changed(uint32_t at, int32_t length) { if (at < ram_size && (ram_pages[at >> 12] || ram_pages[(at - 2 < ram_size ? at - 2 : 0) >> 12])) forget_ram(at, length); }
/** The flash has new content. */
static void forget_flash(uint32_t at, uint32_t length) {
  for (uint32_t p = at >> 12; p <= (at + length - 1) >> 12 && p < 4096; p++) {
    if (flash_pages[p]) for (int i = 1; i <= PAGE / 2; i++) forget(&flash_pages[p][i]);
  }
}

static int32_t loadUseStall(int32_t opcode, int32_t opcode2, bool wide, int32_t loadDest);
static bool setsFlags16(int32_t opcode);
static inline uint32_t code16(uint32_t pc) {
  if (pc - FLASH_AT < FLASH_BYTES) return *(uint16_t*)(flash + (pc - FLASH_AT));
  if (pc - 0x20000000u < ram_size) return *(uint16_t*)(ram + (pc - 0x20000000u));
  return pc < rom_size ? *(uint16_t*)(rom + pc) : 0xde00;
}
static uint32_t expand_imm(uint32_t v, uint8_t* carry) {
  uint32_t b = v & 0xff; *carry = 0;
  if (!(v & 0xc00)) switch (v >> 8 & 3) { case 0: return b; case 1: return b << 16 | b; case 2: return b << 24 | b << 8; default: return b * 0x01010101u; }
  uint32_t one = 0x80 | (v & 0x7f), by = v >> 7 & 31; b = one >> by | one << (32 - by); *carry = b >> 31 ? 2 : 1;
  return b;
}
/** Only the pairs `ADD_IS`, `ADD_RS` ... have a form that sets the flags. */
static int with_flags(int op) {
  switch (op) {
    case ADD_I: return ADD_IS; case ADD_R: return ADD_RS; case SUB_I: return SUB_IS; case SUB_R: return SUB_RS; case RSB_I: return RSB_IS; case RSB_R: return RSB_RS;
    case ADC_I: return ADC_IS; case ADC_R: return ADC_RS; case SBC_I: return SBC_IS; case SBC_R: return SBC_RS; case AND_I: return AND_IS; case AND_R: return AND_RS;
    case ORR_I: return ORR_IS; case ORR_R: return ORR_RS; case EOR_I: return EOR_IS; case EOR_R: return EOR_RS; case BIC_I: return BIC_IS; case BIC_R: return BIC_RS;
    case MVN_R: return MVN_RS; case MOV_I: return MOV_IS; case MOV_R: return MOV_RS; case MUL: return MUL_S;
    case LSL_I: return LSL_IS; case LSR_I: return LSR_IS; case ASR_I: return ASR_IS; case ROR_I: return ROR_IS;
    case LSL_R: return LSL_RS; case LSR_R: return LSR_RS; case ASR_R: return ASR_RS; case ROR_R: return ROR_RS;
  }
  return SLOW;
}

/** Instructions of 16 bits: both chips have the same ones; `m0` says which cycles count. */
static void decode_short(Entry* e, uint32_t pc, uint32_t c, bool flags, bool m0) {
  uint32_t d = c & 7, n = c >> 3 & 7, m = c >> 6 & 7, i5 = c >> 6 & 31, d8 = c >> 8 & 7, i8 = c & 255;
#define SET(o, dd, nn, mm, i, s) (e->op = (o), e->d = (dd), e->n = (nn), e->m = (mm), e->imm = (i), e->sh = (s))
#define FL(o) (flags ? with_flags(o) : (o))
  switch (c >> 11) {
    case 0: if (i5) SET(FL(LSL_I), d, 0, n, 0, i5); else SET(FL(MOV_R), d, 0, n, 0, 0); return;
    case 1: if (i5) SET(FL(LSR_I), d, 0, n, 0, i5); return;
    case 2: if (i5) SET(FL(ASR_I), d, 0, n, 0, i5); return;
    case 3: if (c & 0x400) SET(FL(c & 0x200 ? SUB_I : ADD_I), d, n, 0, m, 0); else SET(FL(c & 0x200 ? SUB_R : ADD_R), d, n, m, 0, 0); return;
    case 4: SET(FL(MOV_I), d8, 0, 0, i8, 0); return;
    case 5: SET(CMP_I, 0, d8, 0, i8, 0); return;
    case 6: SET(FL(ADD_I), d8, d8, 0, i8, 0); return;
    case 7: SET(FL(SUB_I), d8, d8, 0, i8, 0); return;
    case 8: {
      if (c < 0x4400) {
        static const uint8_t two[16] = { AND_R, EOR_R, LSL_R, LSR_R, ASR_R, ADC_R, SBC_R, ROR_R, TST_R, RSB_I, CMP_R, CMN_R, ORR_R, MUL, BIC_R, MVN_R };
        int k = c >> 6 & 15, o = two[k];
        if (k == 8 || k == 10 || k == 11) SET(o, 0, d, n, 0, 0);
        else if (k == 9) SET(FL(o), d, n, 0, 0, 0);
        else SET(FL(o), d, d, n, 0, 0);
        return;
      }
      uint32_t D = (c >> 4 & 8) | d, M = c >> 3 & 15;
      if (c < 0x4500) { if (D < 15) SET(ADD_R, D, D, M, 0, 0); if (M == 15 || (m0 && D == 13)) e->op = SLOW; return; }
      if (c < 0x4600) { if (D < 15 && M < 15) SET(CMP_R, 0, D, M, 0, 0); return; }
      if (c < 0x4700) {
        if (D == 15) { if (M < 15) SET(BX, 0, 0, M, 0, 1); } else if (M == 15 && D == 13) e->op = SLOW; else if (M == 15) SET(MOV_I, D, 0, 0, m0 ? pc + 4 : (pc + 4) & ~3u, 0); else SET(D == 13 ? MOV_SP : MOV_R, D, 0, M, 0, 0);
        return;
      }
      if (M < 15 && !d) SET(c & 0x80 ? BL_REG : BX, 0, 0, M, (pc + 2) | 1, 0);
      return;
    }
    case 9: { uint32_t at = ((pc + 4) & ~3u) + i8 * 4; if (at - FLASH_AT < FLASH_BYTES) SET(LDR_C, d8, 0, 0, *(uint32_t*)(flash + (at - FLASH_AT)), 0); else SET(LDR_A, d8, 0, 0, at, 0); return; }
    case 10: case 11: { static const uint8_t all[8] = { STR_X, STRH_X, STRB_X, LDRSB_X, LDR_X, LDRH_X, LDRB_X, LDRSH_X }; SET(all[c >> 9 & 7], d, n, m, 0, 0); return; }
    case 12: SET(STR_I, d, n, 0, i5 * 4, 0); return;
    case 13: SET(LDR_I, d, n, 0, i5 * 4, 0); return;
    case 14: SET(STRB_I, d, n, 0, i5, 0); return;
    case 15: SET(LDRB_I, d, n, 0, i5, 0); return;
    case 16: SET(STRH_I, d, n, 0, i5 * 2, 0); return;
    case 17: SET(LDRH_I, d, n, 0, i5 * 2, 0); return;
    case 18: SET(STR_I, d8, 13, 0, i8 * 4, 0); return;
    case 19: SET(LDR_I, d8, 13, 0, i8 * 4, 0); return;
    case 20: SET(MOV_I, d8, 0, 0, ((pc + 4) & ~3u) + i8 * 4, 0); return;
    case 21: SET(ADD_I, d8, 13, 0, i8 * 4, 0); return;
    case 22: case 23: {
      if ((c & 0xff00) == 0xb000) { SET(c & 0x80 ? SUB_I : ADD_I, 13, 13, 0, (c & 0x7f) * 4, 0); return; }
      if ((c & 0xff00) == 0xb200) { static const uint8_t x[4] = { SXTH, SXTB, UXTH, UXTB }; SET(x[c >> 6 & 3], d, 0, n, 0, 0); return; }
      if ((c & 0xff00) == 0xba00) { static const uint8_t x[4] = { REV, REV16, SLOW, REVSH }; SET(x[c >> 6 & 3], d, 0, n, 0, 0); return; }
      if ((c & 0xf500) == 0xb100 && !m0) { SET(c & 0x800 ? CBNZ : CBZ, 0, d, 0, pc + 4 + ((c >> 9 & 1) << 6 | (c >> 3 & 31) << 1), 0); return; }
      if ((c & 0xfe00) == 0xb400) { int k = __builtin_popcount(i8); uint32_t all = i8 | (c & 0x100 ? 0x4000 : 0); if (all) SET(STM, 1, 13, 1, all, m0 ? k : k + (c >> 8 & 1) - 1); return; }
      if ((c & 0xfe00) == 0xbc00) { int k = __builtin_popcount(i8); uint32_t all = i8 | (c & 0x100 ? 0x8000 : 0); if (all) SET(LDM, 1, 13, 0, all, c & 0x100 ? (m0 ? k + 2 : k + 3) : (m0 ? k : k - 1)); return; }
      if (c == 0xbf00) { SET(NOP, 0, 0, 0, 0, 0); return; }
      if (c == 0xbf40 || c == 0xbf20) { SET(c == 0xbf40 ? SEND_EVENT : WAIT_EVENT, 0, 0, 0, 0, 0); return; }
      if (c == 0xb672 || c == 0xb662) { SET(c == 0xb672 ? CPSID : CPSIE, 0, 0, 0, 0, 0); return; }
      return; // IT comes from decode()
    }
    case 24: if (i8) SET(STM, !(i8 >> d8 & 1), d8, 0, i8, __builtin_popcount(i8) - !m0); return;
    case 25: if (i8) SET(LDM, !(i8 >> d8 & 1), d8, 0, i8, __builtin_popcount(i8) - !m0); return;
    case 26: case 27: { uint32_t k = c >> 8 & 15, to = pc + 4 + (int32_t)(int8_t)i8 * 2; if (k < 14 && to != pc + 2) SET(BEQ + k, 0, 0, 0, to, 0); return; }
    case 28: { uint32_t to = pc + 4 + ((int32_t)(c << 21) >> 20); if (to != pc + 2) SET(B, 0, 0, 0, to, 0); return; }
  }
}

static uint32_t long_target(uint32_t pc, uint32_t a, uint32_t b) {
  uint32_t s = a >> 10 & 1, i1 = !((b >> 13 & 1) ^ s), i2 = !((b >> 11 & 1) ^ s);
  return pc + 4 + ((int32_t)((s << 24 | i1 << 23 | i2 << 22 | (a & 0x3ff) << 12 | (b & 0x7ff) << 1) << 7) >> 7);
}

/** Instructions of 32 bits of the RP2350. What is not here is done by the emulator's own core. */
static void decode_wide(Entry* e, uint32_t pc, uint32_t a, uint32_t b) {
  uint32_t n = a & 15, t = b >> 12, d = b >> 8 & 15, m = b & 15, i12 = (a >> 10 & 1) << 11 | (b >> 12 & 7) << 8 | (b & 255);
  static const uint8_t table[16] = { AND_I, BIC_I, ORR_I, ORN_I, EOR_I, 0, 0, 0, ADD_I, 0, ADC_I, SBC_I, 0, SUB_I, RSB_I, 0 };
  if ((a & 0xf800) == 0xf000) {
    if (b & 0x8000) {
      if (a == 0xf3ef && (b & 0xf0ff) == 0x8010 && d < 13) { SET(PRIMASK, d, 0, 0, 0, 0); return; }
      if ((a & 0xfff0) == 0xf380 && b == 0x8810 && n < 13) { SET(PRIMASK_SET, 0, n, 0, 0, 0); return; }
      if (a == 0xf3bf && ((b >> 4 & 15) >= 4 && (b >> 4 & 15) <= 6)) { SET(WAIT_2, 0, 0, 0, 0, 0); return; }
      if (a == 0xf3af && b == 0x8000) { SET(WAIT_1, 0, 0, 0, 0, 0); return; }
      if ((b & 0xd000) == 0xd000) { SET(BL, 0, 0, 0, long_target(pc, a, b), 0); return; }
      if ((b & 0xd000) == 0x9000) { if (long_target(pc, a, b) != pc + 4) SET(B_W, 0, 0, 0, long_target(pc, a, b), 0); return; }
      if ((b & 0xd000) == 0x8000 && (a >> 6 & 14) != 14) {
        uint32_t s = a >> 10 & 1, off = s << 20 | (b >> 11 & 1) << 19 | (b >> 13 & 1) << 18 | (a & 63) << 12 | (b & 0x7ff) << 1;
        if (off) SET(B_COND_W, a >> 6 & 15, 0, 0, pc + 4 + ((int32_t)(off << 11) >> 11), 0);
      }
      return;
    }
    if (!(a & 0x200)) {
      bool s = a & 0x10; uint8_t carry; uint32_t v = expand_imm(i12, &carry); int o = table[a >> 5 & 15];
      if (!o) return;
      if (s && d == 15) { int t = o == AND_I ? TST_I : o == ADD_I ? CMN_I : o == SUB_I ? CMP_I : SLOW; if (n < 15) SET(t, 0, n, 0, v, carry); return; }
      if (d == 15) return;
      if (n == 15) { if (o == ORR_I) SET(s ? MOV_IS : MOV_I, d, 0, 0, v, carry); else if (o == ORN_I && !s) SET(MOV_I, d, 0, 0, ~v, 0); return; }
      if (s && o == ORN_I) return;
      SET(s ? with_flags(o) : o, d, n, 0, v, carry);
      return;
    }
    uint32_t k = a >> 4 & 31, lsb = (b >> 12 & 7) << 2 | (b >> 6 & 3), width = (b & 31) + 1;
    if (d >= 15) return;
    if (k == 4) { SET(MOV_I, d, 0, 0, n << 12 | i12, 0); return; }
    if (k == 12) { SET(MOVT, d, 0, 0, (n << 12 | i12) << 16, 0); return; }
    if (k == 0) { if (n == 15) SET(MOV_I, d, 0, 0, ((pc + 4) & ~3u) + i12, 0); else SET(ADD_I, d, n, 0, i12, 0); return; }
    if (k == 10) { if (n == 15) SET(MOV_I, d, 0, 0, ((pc + 4) & ~3u) - i12, 0); else SET(SUB_I, d, n, 0, i12, 0); return; }
    if ((k == 20 || k == 28) && n < 15 && lsb + width <= 32) { SET(k == 28 ? UBFX : SBFX, d, n, 0, lsb, 32 - width); return; }
    if (k == 22 && width - 1 >= lsb) { uint32_t w = width - lsb; SET(BFI, d, n == 15 ? NONE : n, 0, (w >= 32 ? ~0u : (1u << w) - 1) << lsb, lsb); return; }
    return;
  }
  if ((a & 0xfe40) == 0xe800) {
    uint32_t list = b, up = (a >> 7 & 3) == 1, down = (a >> 7 & 3) == 2, back = a >> 5 & 1, k = __builtin_popcount(list);
    if ((!up && !down) || !list || n == 15 || (list & 0x2000) || (list >> n & 1)) return;
    if (a & 0x10) SET(LDM, back, n, down, list, list & 0x8000 ? k + 2 : k - 1); else if (!(list & 0x8000)) SET(STM, back, n, down, list, k - 1);
    return;
  }
  if ((a & 0xfe40) == 0xe840) {
    if ((a & 0xfff0) == 0xe8d0 && (b & 0xffe0) == 0xf000) { if (m < 15) SET(b & 16 ? TBH : TBB, 0, n, m, pc + 4, 0); return; }
    if (!(a & 0x120)) { // LDREX and its family. m: is it exclusive? sh: its size. d gets the result of STREX, which is in another place for the long form
      uint32_t kind = b >> 4 & 15, load = a & 0x10; bool word = !(a & 0x80);
      if (n >= 13 || t >= 13 || (!word && ((kind & 3) == 3 || kind < 4)) || kind == 6 && !word) return;
      if (load) SET(LOCK_LOAD, t, n, word || (kind & 4), word ? (b & 255) * 4 : 0, word ? 2 : kind & 3);
      else { uint32_t to = word ? d : m; if ((word || kind & 4) && to >= 13) return; SET(LOCK_STORE, t, n, word || (kind & 4) ? to : NONE, word ? (b & 255) * 4 : 0, word ? 2 : kind & 3); }
      return;
    }
    if (n == 15 || t == 15 || d == 15) return;
    uint32_t off = (b & 255) * 4;
    SET(a & 0x10 ? LDRD : STRD, t, n, d, a & 0x80 ? off : -off, (a >> 8 & 1) | (a >> 5 & 1) << 1);
    return;
  }
  if ((a & 0xfe00) == 0xea00) {
    uint32_t type = b >> 4 & 3, by = (b >> 12 & 7) << 2 | (b >> 6 & 3), k = a >> 5 & 15; bool s = a & 0x10; int o = table[k];
    if (!o || m == 15) return;
    if (type && !by) return; // by 32, or RRX
    if (k == 2 && n == 15) { // MOV and the shifts
      if (d == 15) return;
      if (!by) SET(s ? MOV_RS : MOV_R, d, 0, m, 0, 0); else SET((s ? LSL_IS : LSL_I) + type, d, 0, m, 0, by);
      return;
    }
    if (s && (type || by)) { // the shift changes C only for the logical ones
      if (n == 15 || (k != 8 && k != 13)) return;
      if (d == 15) { if (k == 13) SET(CMP_H, 0, n, m, type, by); } else SET(k == 8 ? ADD_HS : SUB_HS, d, n, m, type, by);
      return;
    }
    if (s && d == 15) { int t = k == 0 ? TST_R : k == 8 ? CMN_R : k == 13 ? CMP_R : SLOW; if (n < 15) SET(t, 0, n, m, 0, 0); return; }
    if (d == 15) return;
    int shape = type || by > 3 ? 2 : 1;
    if (k == 3 && n == 15) { SET(s ? MVN_RS : shape == 2 ? MVN_H : MVN_R, d, 0, m, type, by); return; }
    if (n == 15 || (s && k == 3)) return;
    SET(s ? with_flags(o + 1) : o + shape, d, n, m, type, by);
    return;
  }
  if ((b >> 8 & 15) == 10 && ((a & 0xee00) == 0xee00 || (a & 0xfe00) == 0xec00 || (a & 0xff00) == 0xed00)) { // the FPU, numbers of 32 bits
    uint32_t sd = t << 1 | (a >> 6 & 1), sn = n << 1 | (b >> 7 & 1), sm = m << 1 | (b >> 5 & 1), k = a >> 4 & 11; bool two = b & 0x40;
    if ((a & 0xff00) == 0xee00 && !(b & 16)) {
      if (k == 3) SET(FP_MATH, sd, sn, sm, 0, two); else if (k == 2 && !two) SET(FP_MATH, sd, sn, sm, 0, 2); else if (k == 8 && !two) SET(FP_MATH, sd, sn, sm, 0, 3);
      else if ((a & 0xffbf) == 0xeeb0 && two) SET(FP_MOVE, sd, 0, sm, 0, b >> 7 & 1); // VMOV, VABS
      else if ((a & 0xffbf) == 0xeeb1 && (b & 0xc0) == 0x40) SET(FP_MOVE, sd, 0, sm, 0, 2); // VNEG
      else if ((a & 0xffbf) == 0xeeb4 && two) SET(FP_CMP, sd, 0, sm, a << 16 | b, 0);
      else SET(FP_ANY, 0, 0, 0, a << 16 | b, 0);
    } else if ((a & 0xffe0) == 0xee00 && t < 15) SET(a & 16 ? FP_OUT : FP_IN, t, sn, 0, 0, 0);
    else if (a == 0xeef1 && t == 15) SET(FP_FLAGS, 0, 0, 0, 0, 0);
    else if ((a & 0xff20) == 0xed00) {
      uint32_t off = a & 0x80 ? (b & 255) * 4 : -(b & 255) * 4;
      if (n < 15) SET(a & 16 ? FP_LOAD : FP_STORE, sd, n, 0, off, 0); else if (a & 16) SET(FP_LOAD_A, sd, 0, 0, ((pc + 4) & ~3u) + off, 0);
    } else if (a >> 8 == 0xfe || a == 0xed2d || a == 0xecbd) SET(FP_ANY, 0, 0, 0, a << 16 | b, 0);
    return;
  }
  if (a == 0xf85d && b == 0xfb04) { SET(LDM, 1, 13, 0, 0x8000, 3); return; } // POP {PC}, the long form
  if ((a & 0xff7f) == 0xf85f && t == 15) { SET(JUMP_AT, 0, 0, 0, ((pc + 4) & ~3u) + (a & 0x80 ? (b & 0xfff) : -(b & 0xfff)), 0); return; }
  if ((a & 0xfe00) == 0xf800) {
    bool load = a & 0x10, sign = a & 0x100; uint32_t size = a >> 5 & 3;
    if (load && size < 2 && t == 15) { SET(WAIT_1, 0, 0, 0, 0, 0); return; } // PLD: only a hint
    if (size == 3 || t == 15 || (sign && !load) || (sign && size == 2)) return;
    int kind = load ? (sign ? 3 + size : size == 2 ? 0 : 1 + size) : 5 + (size == 2 ? 0 : 1 + size); // in the order of LDR_I ... STRH_I
    if (n == 15) {
      uint32_t at = ((pc + 4) & ~3u) + (a & 0x80 ? (b & 0xfff) : -(b & 0xfff));
      if (load && size == 2 && at - FLASH_AT < FLASH_BYTES && !(at & 3)) SET(LDR_C, t, 0, 0, *(uint32_t*)(flash + (at - FLASH_AT)), 0); else if (load && size == 2) SET(LDR_A, t, 0, 0, at, 0);
      return;
    }
    if (a & 0x80) { SET(LDR_I + kind, t, n, 0, b & 0xfff, 0); return; }
    if (!(b & 0x800)) { if (!(b & 0x7c0) && m < 15) SET(LDR_X + kind, t, n, m, 0, b >> 4 & 3); return; }
    uint32_t off = b & 0x200 ? b & 255 : -(b & 255);
    if ((b & 0x500) == 0x400) { SET(LDR_I + kind, t, n, 0, off, 0); return; }
    if (b & 0x100 || !(b & 0x400)) { if (n != t) SET(MOVE_WB, t, n, !(b & 0x400), off, kind); }
    return;
  }
  if ((a & 0xff00) == 0xfa00) {
    if ((a & 0x80) == 0 && (b & 0xf0f0) == 0xf000) { if (d < 13 && n < 15 && m < 15) SET((a & 0x10 ? LSL_RS : LSL_R) + (a >> 5 & 3), d, n, m, 0, 0); return; }
    if ((b & 0xf0f0) == 0xf080 && n == 15 && d < 15 && m < 15) { int k = a >> 4 & 15, o = k == 0 ? SXTH : k == 1 ? UXTH : k == 4 ? SXTB : k == 5 ? UXTB : SLOW; if (o != SLOW) SET(o, d, 0, m, 0, 0); return; }
    if ((a & 0xfff0) == 0xfa90 && (b & 0xf0c0) == 0xf080 && d < 15 && m < 15) { static const uint8_t x[4] = { REV, REV16, RBIT, REVSH }; SET(x[b >> 4 & 3], d, 0, m, 0, 0); return; }
    if ((a & 0xfff0) == 0xfab0 && (b & 0xf0f0) == 0xf080 && d < 15 && m < 15) SET(CLZ, d, 0, m, 0, 0);
    return;
  }
  if ((a & 0xff00) == 0xfb00) {
    uint32_t k = a >> 4 & 15, o2 = b >> 4 & 15;
    if (d == 15 || n == 15 || m == 15) return;
    if (k == 0 && o2 == 0) { if (t == 15) SET(MUL, d, n, m, 0, 0); else SET(MLA, d, n, m, 0, t); }
    else if (k == 0 && o2 == 1 && t < 15) SET(MLS, d, n, m, 0, t);
    else if (k == 11 && o2 == 15 && t == 15) SET(UDIV, d, n, m, 0, 0);
    else if (k == 9 && o2 == 15 && t == 15) SET(SDIV, d, n, m, 0, 0);
    else if (!o2 && t < 15 && t != d && (k == 8 || k == 10 || k == 12 || k == 14)) SET(k == 8 ? SMULL : k == 10 ? UMULL : k == 12 ? SMLAL : UMLAL, t, n, m, 0, d);
  }
}

static uint32_t next_it(uint32_t it) { return it & 7 ? (it & 0xe0) | (it << 1 & 0x1f) : 0; }

/** Makes the entry for the instruction at `pc`. Inside an IT block `it` is its state at this instruction. */
static bool is_watched(uint32_t pc);
static int decode_one(Entry* e, uint32_t pc, uint32_t it, bool m0) {
  uint32_t a = code16(pc), b = 0; bool wide = a >= 0xe800;
  SET(SLOW, 0, 0, 0, 0, 0); e->it = it; e->op2 = 0; e->attr = 0;
  if (wide) b = code16(pc + 2);
  if (m0) {
    if (wide) {
      e->attr = WIDE;
      if ((a & 0xf800) == 0xf000 && (b & 0xd000) == 0xd000) SET(BL, 0, 0, 0, long_target(pc, a, b), 0);
      else if (a == 0xf3bf && (b >> 4 & 15) >= 4 && (b >> 4 & 15) <= 6) SET(WAIT_2, 0, 0, 0, 0, 0);
      else if (a == 0xf3ef && (b & 0xf0ff) == 0x8010 && (b >> 8 & 15) < 13) SET(PRIMASK, b >> 8 & 15, 0, 0, 0, 0);
      else if ((a & 0xfff0) == 0xf380 && b == 0x8810 && (a & 15) < 13) SET(PRIMASK_SET, 0, a & 15, 0, 0, 0);
    } else if (pc < rom_size && (a & 0xff00) == 0xde00) SET(ROM_CALL, 0, 0, 0, a & 255, 0);
    else decode_short(e, pc, a, true, true);
    return wide ? 2 : 1;
  }
  uint32_t attr = wide ? WIDE | ((pc & 2) ? JUMPED : 0) : setsFlags16(a) ? SETS_FLAGS : 0;
  for (int r = 0; r < 16; r++) { int s = loadUseStall(a, b, wide, r); if (s) attr |= 1u << r; if (s == 2) attr |= TWICE; }
  if (wide) decode_wide(e, pc, a, b); else decode_short(e, pc, a, !it, false);
  e->attr = attr;
  if (it) { e->op2 = e->op; e->op = COND; }
  return wide ? 2 : 1;
}
static void decode(Entry* e, uint32_t pc, bool m0) {
  int len = decode_one(e, pc, 0, m0);
  if (UNLIKELY(is_watched(pc))) { SET(SLOW, 0, 0, 0, 0, 0); return; }
  uint32_t a = code16(pc);
  if (m0 || len == 2 || a >> 8 != 0xbf || !(a & 15)) return;
  // IT: up to four instructions behind it have a condition
  uint32_t at = pc + 2; Entry* p = e + 1; int count = 0;
  for (uint32_t it = a & 255; it; it = next_it(it)) {
    if ((at ^ pc) >> 12) { e->op = SLOW; return; }
    int n = decode_one(p, at, it, false); p += n; at += 2 * n; count++;
  }
  if (((at - 1) ^ pc) >> 12) { e->op = SLOW; return; }
  SET(IT, 0, 0, 0, a & 255, 0);
}
