// The fast core, part 2: it runs decoded instructions. chip.c includes this file twice: once for the Cortex-M0+ of the RP2040
// (M33 = 0) and once for the Cortex-M33 of the RP2350 (M33 = 1).
// The emulator's own core stays the owner of everything: we take its registers, run, and give them back. Interrupts, exceptions,
// the FPU, coprocessors and rare instructions are its work (label `slow`).

static NOINLINE void RUN(CORE* core, int64_t limit) {
  Side* side = &sides[core == cores[1]];
  uint32_t* const r = REGS(core);
  uint8_t* const mem = ram; uint8_t* const rofs = flash;
  Entry *u, *pg = 0, *last = side->last, *folded = side->folded;
  uint32_t late = side->late, base = 1, npc, nr, zr, c, v;
  int64_t cy;
#if M33
  Entry* stalled = 0; int stall = 0; // the last instruction that had to wait, and how long
#define GET_FLAGS { uint32_t x = core->regs->xpsr; nr = x; zr = !(x >> 30 & 1); c = x >> 29 & 1; v = x >> 28 & 1; }
#define PRIMASK_OF(core) (core)->regs->primask
#define WAITING_IRQ(core) CortexM33Core_wakeEventPending(core)
#define IO_CYCLES(a, write) ((a) - 0x40000000u < 0x10000000u ? (write ? 3 : 2) : 0) + ((a) - 0x50100000u < 0x10000u && !(write))
#define PUT_FLAGS core->regs->xpsr = (core->regs->xpsr & 0x0fffffff) | (nr & 0x80000000u) | (uint32_t)(zr == 0) << 30 | c << 29 | v << 28
#define HANDLER M33Registers_inHandlerMode(core->regs)
#define SPECIAL(a) ((a) >> 24 == 0xff && HANDLER)
#else
#define GET_FLAGS { nr = core->N ? 0x80000000u : 0; zr = !core->Z; c = core->C; v = core->V; }
#define PRIMASK_OF(core) (core)->PM
#define WAITING_IRQ(core) ((core)->pendingInterrupts & (core)->enabledInterrupts || (core)->pendingNMI || (core)->pendingPendSV || (core)->pendingSVCall || (core)->pendingSystick)
#define IO_CYCLES(a, write) ((a) >> 28 == 13 ? 0 : (a) >> 28 == 4 ? (write ? 4 : 3) : 1)
#define PUT_FLAGS (core->N = nr >> 31, core->Z = zr == 0, core->C = c, core->V = v)
#define HANDLER (core->currentMode == ExecutionModeM0_Mode_Handler)
#define SPECIAL(a) ((a) >> 28 == 15 && HANDLER)
#endif
#define LEN (M33 ? 1 + (u->attr >> 24 & 1) : 1)
#define PC (base + (uint32_t)((u - pg - 1) << 1))
#define NEXT { last = u; u += LEN; continue; }
#define GO(to) { npc = (to); last = u; if (M33) late = JUMPED; if ((npc ^ base) >> 12) goto far; u = pg + 1 + ((npc & (PAGE - 1)) >> 1); if (cy >= limit) goto out; continue; }
#define NZ(x) (nr = zr = (x))
#define MORE(m33, m0) (cy += M33 ? (m33) : (m0))
// Memory: the RAM and the flash directly, everything else through the emulator's peripherals
#define IN_RAM(a, size) ((a) - 0x20000000u <= ram_size - (size))
#define IN_FLASH(a) ((a) - 0x10000000u < 0x1000000u)
#define ALIGNED(a, size) (M33 || !((a) & ((size) - 1)))
#define READ(to, a, type, size) { uint32_t a_ = (a); \
    if (LIKELY(IN_RAM(a_, size) && ALIGNED(a_, size))) { to = *(type UNALIGNED*)(mem + (a_ - 0x20000000u)); MORE(0, 1); } \
    else if (IN_FLASH(a_) && ALIGNED(a_, size)) { to = *(type UNALIGNED*)(rofs + (a_ - 0x10000000u)); MORE(0, 1); } \
    else { core->cycles = cy; r[15] = PC; to = (type)io_read(core == cores[1], a_, size); cy += IO_CYCLES(a_, false); if (leave) limit = 0; } }
#define WRITE(a, value, type, size) { uint32_t a_ = (a), v_ = (value); \
    if (LIKELY(IN_RAM(a_, size) && ALIGNED(a_, size))) { *(type UNALIGNED*)(mem + (a_ - 0x20000000u)) = (type)v_; MORE(0, 1); if (UNLIKELY(ram_pages[(a_ - 0x20000000u) >> 12] != 0)) forget_ram(a_ - 0x20000000u, size); } \
    else { core->cycles = cy; r[15] = PC; io_write(core == cores[1], a_, v_, size); cy += IO_CYCLES(a_, true); if (leave) limit = 0; } }
#define DONE_IO { if (UNLIKELY(limit == 0)) { last = u; u += LEN; goto out; } NEXT }
#define LOADED(reg) (late = M33 ? BY_LOAD | 1u << (reg) : 0)

  cy = core->cycles; GET_FLAGS
  npc = r[15] & ~1u;
  if (core->interruptsUpdated) goto slow_here;
  goto far;

far: // to another page
  pg = page_of(npc);
  if (!pg) goto slow_here;
  base = npc & ~(uint32_t)(PAGE - 1); u = pg + 1 + ((npc & (PAGE - 1)) >> 1);
  if (cy >= limit) goto out;
#if M33
  { uint32_t it = M33Registers_itState_get(core->regs); // an interrupt came between two instructions of an IT block
    if (it) { if (u->op != COND || u->it != it) goto slow; M33Registers_itState_set(core->regs, 0); } }
#endif

  for (;;) {
    int op = u->op;
#if M33
    if (UNLIKELY(u->attr & late)) {
      if (op > PAGE_END) {
        uint32_t both = u->attr & late;
        stall = (both & 0xffff ? (late & BY_LOAD) && (u->attr & TWICE) ? 2 : 1 : 0) + (both & JUMPED ? 1 : 0); stalled = u; cy += stall;
        late = 0;
      }
    } else late = 0;
#endif
    cy++;
  again:
    switch (op) {
      case DECODE: decode(u, PC, !M33); cy--; continue;
      case PAGE_END: { cy--; npc = PC; Entry* p = page_of(npc); if (!p) goto slow_here; p[0] = *last; if (folded == last) folded = p; last = p; goto far; }
      case SLOW: cy--; goto slow;
#if !M33
      case ROM_CALL: cy--; goto rom_call;
#endif

      // A condition of an IT block
#if M33
      case COND: {
        bool yes; switch (u->it >> 5) { case 0: yes = !zr; break; case 1: yes = c; break; case 2: yes = nr >> 31; break; case 3: yes = v; break; case 4: yes = c && zr; break; case 5: yes = nr >> 31 == v; break; case 6: yes = zr && nr >> 31 == v; break; default: yes = true; }
        if (u->it >> 4 < 15 && (u->it & 0x10)) yes = !yes;
        if (!yes) NEXT
        op = u->op2; goto again;
      }
      // The FPU. When the program uses it for the first time, or in an interrupt, its registers have to be saved: the emulator does that.
      // `now` is the cycle in which the instruction starts, without the wait for a register that the loop above has added already.
#define FP { if (UNLIKELY(!(core->regs->control & 4) || (((M33CoreState*)CortexM33Core_ppb(core))->cpacr & 0x300000) != 0x300000)) { cy--; goto slow; } }
#define FP_NOW (cy - 1 - (stalled == u ? stall : 0))
      case JUMP_AT: { // LDR PC, [PC, n]: a jump far away
        uint32_t at = u->imm, to; if (IN_RAM(at, 4)) to = *(uint32_t*)(mem + (at - 0x20000000u)); else if (IN_FLASH(at)) to = *(uint32_t*)(rofs + (at - 0x10000000u)); else { cy--; goto slow; }
        if (at & 3 || SPECIAL(to)) { cy--; goto slow; }
        cy += 3; GO(to & ~1u)
      }
      case FP_MATH: { FP
        uint32_t *s = (uint32_t*)core->regs->s, x = s[u->n], y = s[u->m], z; int64_t now = FP_NOW, wait = fp_wait(core, now, true, u->n, u->m); float p, q; memcpy(&p, &x, 4); memcpy(&q, &y, 4);
        switch (u->sh) { case 0: p += q; break; case 1: p -= q; break; case 2: p *= q; break; default: p /= q; }
        memcpy(&z, &p, 4);
        if (LIKELY((core->regs->fpscr & 0x01c00010) == 0x10 && ((z & 0x7fffffff) - 0x00800001u < 0x7effffffu || (u->sh < 2 && !(z << 1))))) s[u->d] = z; // usual numbers, rounded to the nearest, and the flag for "not exact" is set already
        else { s[u->d] = binaryBits(core->fpResultScratch, u->sh, x, y, core->regs->fpscr); core->regs->fpscr = core->fpResultScratch->fpscr; }
        core->fpReady[u->d] = now + wait + (u->sh == 3 ? FP_LONG_BUSY + 1 : FP_LATE); if (u->sh == 3) core->fpBusyUntil = now + wait + FP_LONG_BUSY;
        cy += wait; NEXT
      }
      case FP_MOVE: { FP
        uint32_t *s = (uint32_t*)core->regs->s, x = s[u->m]; int64_t now = FP_NOW, wait = fp_wait(core, now, false, u->m, u->m);
        s[u->d] = u->sh == 0 ? x : u->sh == 1 ? x & 0x7fffffff : x ^ 0x80000000; core->fpReady[u->d] = now + wait + 1; cy += wait; NEXT
      }
      case FP_IN: { FP core->regs->s[u->n] = r[u->d]; core->fpReady[u->n] = FP_NOW + 1; NEXT }
      case FP_OUT: { FP int64_t now = FP_NOW; r[u->d] = core->regs->s[u->n]; cy += fp_wait(core, now, false, u->n, u->n); late = 1u << u->d; NEXT }
      case FP_LOAD: { if ((r[u->n] + u->imm) & 3) { cy--; goto slow; } FP core->fpReady[u->d] = FP_NOW + 1; uint32_t x; READ(x, r[u->n] + u->imm, uint32_t, 4) core->regs->s[u->d] = x; DONE_IO }
      case FP_LOAD_A: { FP core->fpReady[u->d] = FP_NOW + 1; uint32_t x; READ(x, u->imm, uint32_t, 4) core->regs->s[u->d] = x; DONE_IO }
      case FP_STORE: { if ((r[u->n] + u->imm) & 3) { cy--; goto slow; } FP int64_t now = FP_NOW; cy += fp_wait(core, now, false, u->d, u->d); WRITE(r[u->n] + u->imm, core->regs->s[u->d], uint32_t, 4) DONE_IO }
      case FP_CMP: { FP
        uint32_t *s = (uint32_t*)core->regs->s, x = s[u->d], y = s[u->m]; int64_t now = FP_NOW; float p, q; memcpy(&p, &x, 4); memcpy(&q, &y, 4);
        if (UNLIKELY(p != p || q != q || core->regs->fpscr & 0x01000000)) goto fp_any;
        core->regs->fpscr = (core->regs->fpscr & 0x0fffffff) | (p < q ? 8u : p > q ? 2u : 6u) << 28; cy += fp_wait(core, now, true, u->d, u->m); NEXT
      }
      case FP_FLAGS: { FP uint32_t x = core->regs->fpscr; nr = x; zr = !(x >> 30 & 1); c = x >> 29 & 1; v = x >> 28 & 1; cy++; NEXT }
      case FP_ANY: FP fp_any: { core->cycles = FP_NOW; PUT_FLAGS; int n = fpuExecute(core, u->imm >> 16, u->imm & 0xffff); if (n < 0) { cy--; goto slow; } cy += n - 1; NEXT }
      case IT: if (folded != last && !(last->attr & WIDE)) { cy--; folded = u; } else folded = 0; NEXT
#endif
      case NOP: if (M33) { if (folded != last && !(last->attr & WIDE)) { cy--; folded = u; } else folded = 0; } NEXT
      case WAIT_1: NEXT
      case WAIT_2: MORE(1, 2); last = u; u += 2; continue;
      case SEND_EVENT: {
        CORE* other = core->otherCore; core->eventRegistered = true;
        if (other->waiting) { if (waits_in_rom(core != cores[1])) NEXT cy--; goto slow; }
        if (M33 ? !((CortexM33Core*)other)->heldInReset : 1) other->eventRegistered = true;
        NEXT
      }
      case WAIT_EVENT: if (!core->eventRegistered) { cy--; goto slow; } core->eventRegistered = false; MORE(0, 1); NEXT
#if M33
      case LOCK_LOAD: {
        uint32_t at = r[u->n] + u->imm - 0x20000000u; int size = u->sh;
        if (at > ram_size - 4 || at & ((1u << size) - 1)) { cy--; goto slow; }
        r[u->d] = size == 0 ? mem[at] : size == 1 ? *(uint16_t*)(mem + at) : *(uint32_t*)(mem + at);
        if (u->m) { core->exclusiveOpen = true; chip_reserve(core, at + 0x20000000u); }
        cy++; NEXT
      }
      case LOCK_STORE: {
        uint32_t at = r[u->n] + u->imm - 0x20000000u, x = r[u->d]; int size = u->sh;
        if (at > ram_size - 4 || at & ((1u << size) - 1)) { cy--; goto slow; }
        cy++;
        if (u->m != NONE) { bool open = core->exclusiveOpen; core->exclusiveOpen = false; r[u->m] = !open; if (!open) NEXT core->eventRegistered = true; }
        if (size == 0) mem[at] = x; else if (size == 1) *(uint16_t*)(mem + at) = x; else *(uint32_t*)(mem + at) = x;
        chip_stored(core, at + 0x20000000u);
        if (UNLIKELY(ram_pages[at >> 12] != 0)) forget_ram(at, 1 << size);
        NEXT
      }
#endif
      case CPSID: PRIMASK_OF(core) = 1; NEXT
      case CPSIE: PRIMASK_OF(core) = 0; if (WAITING_IRQ(core)) { core->interruptsUpdated = true; limit = 0; } DONE_IO
      case PRIMASK_SET: {
        uint32_t mask = r[u->n] & 1; if (!M33) cy += 2;
        if (!mask && PRIMASK_OF(core) && WAITING_IRQ(core)) { core->interruptsUpdated = true; limit = 0; }
        PRIMASK_OF(core) = mask; last = u; u += 2; if (limit == 0) goto out; continue;
      }
      case PRIMASK: r[u->d] = PRIMASK_OF(core) & 1; if (!M33) cy += 2; last = u; u += 2; continue;

      // Arithmetic
#define SHIFTED(x) ({ uint32_t x_ = (x), s_ = u->sh; u->imm == 0 ? x_ << s_ : u->imm == 1 ? x_ >> s_ : u->imm == 2 ? (uint32_t)((int32_t)x_ >> s_) : x_ >> s_ | x_ << (32 - s_); })
#define THREE(name, what) \
      case name##_I: { uint32_t a = r[u->n], b = u->imm; r[u->d] = (what); NEXT } \
      case name##_R: { uint32_t a = r[u->n], b = M33 ? r[u->m] << u->sh : r[u->m]; r[u->d] = (what); NEXT } \
      case name##_H: if (M33) { uint32_t a = r[u->n], b = SHIFTED(r[u->m]); r[u->d] = (what); late = 1u << u->d; NEXT } goto slow;
      THREE(ADD, a + b) THREE(SUB, a - b) THREE(RSB, b - a) THREE(ADC, a + b + c) THREE(SBC, a - b - !c)
      THREE(AND, a & b) THREE(ORR, a | b) THREE(EOR, a ^ b) THREE(BIC, a & ~b) THREE(ORN, a | ~b)
      case MVN_R: r[u->d] = ~(r[u->m] << u->sh); NEXT
      case MVN_H: if (M33) { r[u->d] = ~SHIFTED(r[u->m]); late = 1u << u->d; NEXT } goto slow;
#define SUM(a, b, carry) uint32_t a_ = (a), b_ = (b); uint64_t s_ = (uint64_t)a_ + b_ + (carry); uint32_t y = (uint32_t)s_; NZ(y); c = (uint32_t)(s_ >> 32); v = (~(a_ ^ b_) & (a_ ^ y)) >> 31
#define DIFF(a, b) uint32_t a_ = (a), b_ = (b), y = a_ - b_; NZ(y); c = a_ >= b_; v = ((a_ ^ b_) & (a_ ^ y)) >> 31
      case ADD_IS: { SUM(r[u->n], u->imm, 0); r[u->d] = y; NEXT }
      case ADD_RS: { SUM(r[u->n], r[u->m], 0); r[u->d] = y; NEXT }
#if M33
      // The flags of these three come late: a condition right behind waits for them
#define LATE_FLAGS_NOW(reg) { late = 1u << (reg); int next = u[2].op; if (next == IT || (next >= BEQ && next <= BLE)) cy++; NEXT }
#define KNOWN_NEXT if (UNLIKELY(u[2].op == DECODE || u[2].op == PAGE_END || u[2].op == SLOW)) { cy--; goto slow; }
      case ADD_HS: { KNOWN_NEXT SUM(r[u->n], SHIFTED(r[u->m]), 0); r[u->d] = y; LATE_FLAGS_NOW(u->d) }
      case SUB_HS: { KNOWN_NEXT DIFF(r[u->n], SHIFTED(r[u->m])); r[u->d] = y; LATE_FLAGS_NOW(u->d) }
      case CMP_H: { KNOWN_NEXT DIFF(r[u->n], SHIFTED(r[u->m])); LATE_FLAGS_NOW(15) }
#endif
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
#define CARRY if (M33 && u->sh) c = u->sh - 1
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
      case MUL_S: r[u->d] = NZ(r[u->n] * r[u->m]); if (M33) late = 1u << u->d; NEXT
#if M33
      case CLZ: { uint32_t x = r[u->m]; r[u->d] = x ? __builtin_clz(x) : 32; NEXT }
      case RBIT: r[u->d] = __builtin_bitreverse32(r[u->m]); NEXT
      case UBFX: r[u->d] = r[u->n] >> u->imm << u->sh >> u->sh; NEXT
      case SBFX: r[u->d] = (uint32_t)((int32_t)(r[u->n] >> u->imm << u->sh) >> u->sh); NEXT
      case BFI: r[u->d] = (r[u->d] & ~u->imm) | (u->n == NONE ? 0 : (r[u->n] << u->sh) & u->imm); NEXT
      case MUL: r[u->d] = r[u->n] * r[u->m]; late = 1u << u->d; NEXT
      case MLA: r[u->d] = r[u->sh] + r[u->n] * r[u->m]; late = 1u << u->d; NEXT
      case MLS: r[u->d] = r[u->sh] - r[u->n] * r[u->m]; late = 1u << u->d; NEXT
#define LONG(x) { uint64_t y = (x); r[u->d] = (uint32_t)y; r[u->sh] = (uint32_t)(y >> 32); late = 1u << u->d | 1u << u->sh; NEXT }
      case UMULL: LONG((uint64_t)r[u->n] * r[u->m])
      case SMULL: LONG((uint64_t)((int64_t)(int32_t)r[u->n] * (int32_t)r[u->m]))
      case UMLAL: LONG(((uint64_t)r[u->sh] << 32 | r[u->d]) + (uint64_t)r[u->n] * r[u->m])
      case SMLAL: LONG(((uint64_t)r[u->sh] << 32 | r[u->d]) + (uint64_t)((int64_t)(int32_t)r[u->n] * (int32_t)r[u->m]))
#define DIVIDE(a, b) { uint32_t a_ = (a), b_ = (b); if (b_) { int k = __builtin_clz(b_) - (a_ ? __builtin_clz(a_) : 32); cy += k < 0 ? 1 : 3 + (k >> 2); } late = 1u << u->d | 1u << 15; NEXT }
      case UDIV: { uint32_t a = r[u->n], b = r[u->m]; r[u->d] = b ? a / b : 0; DIVIDE(a, b) }
      case SDIV: { uint32_t a = r[u->n], b = r[u->m]; r[u->d] = !b ? 0 : b == ~0u ? -a : (uint32_t)((int32_t)a / (int32_t)b); DIVIDE((int32_t)a < 0 ? -a : a, (int32_t)b < 0 ? -b : b) }
#endif

      // Memory
      case LDR_C: r[u->d] = u->imm; MORE(0, 1); LOADED(u->d); NEXT
      case LDR_A: { uint32_t x; READ(x, u->imm, uint32_t, 4) r[u->d] = x; LOADED(u->d); DONE_IO }
#define LOAD_OP(name, type, size, sign) \
      case name##_I: { sign x; READ(x, r[u->n] + u->imm, type, size) r[u->d] = (uint32_t)x; LOADED(u->d); DONE_IO } \
      case name##_X: { sign x; READ(x, r[u->n] + (M33 ? r[u->m] << u->sh : r[u->m]), type, size) r[u->d] = (uint32_t)x; LOADED(u->d); DONE_IO }
      LOAD_OP(LDR, uint32_t, 4, uint32_t) LOAD_OP(LDRB, uint8_t, 1, uint32_t) LOAD_OP(LDRH, uint16_t, 2, uint32_t) LOAD_OP(LDRSB, int8_t, 1, int32_t) LOAD_OP(LDRSH, int16_t, 2, int32_t)
#define STORE_OP(name, type, size) \
      case name##_I: { WRITE(r[u->n] + u->imm, r[u->d], type, size) DONE_IO } \
      case name##_X: { WRITE(r[u->n] + (M33 ? r[u->m] << u->sh : r[u->m]), r[u->d], type, size) DONE_IO }
      STORE_OP(STR, uint32_t, 4) STORE_OP(STRB, uint8_t, 1) STORE_OP(STRH, uint16_t, 2)
      case LDM: { // and POP
        uint32_t list = u->imm, k = __builtin_popcount(list) * 4, at = r[u->n] - (u->m ? k : 0); uint8_t* p;
        if (!IN_RAM(at, k) || at & 3) { if (!IN_FLASH(at) || at & 3) { cy--; goto slow; } p = rofs + (at - 0x10000000u); } else p = mem + (at - 0x20000000u);
        uint32_t to = 0;
        if (list & 0x8000) { to = *(uint32_t*)(p + k - 4); if (SPECIAL(to)) { cy--; goto slow; } }
        if (u->d) r[u->n] = u->m ? at : at + k;
        for (uint32_t rest = list & 0x7fff; rest; rest &= rest - 1, p += 4) r[__builtin_ctz(rest)] = *(uint32_t*)p;
        cy += u->sh;
        if (list & 0x8000) GO(to & ~1u)
        if (M33) late = BY_LOAD | 1u << (31 - __builtin_clz(list));
        NEXT
      }
      case STM: { // and PUSH
        uint32_t list = u->imm, k = __builtin_popcount(list) * 4, at = r[u->n] - (u->m ? k : 0), o = at - 0x20000000u;
        if (!IN_RAM(at, k) || at & 3) { cy--; goto slow; }
        uint8_t* p = mem + o;
        for (uint32_t rest = list; rest; rest &= rest - 1, p += 4) *(uint32_t*)p = r[__builtin_ctz(rest)];
        if (u->d) r[u->n] = u->m ? at : at + k;
        cy += u->sh;
        if (UNLIKELY(ram_pages[o >> 12] || ram_pages[(o + k - 1) >> 12])) forget_ram(o, k);
        NEXT
      }
#if M33
      case MOVE_WB: { // the address register moves along
        uint32_t at = r[u->n], to = at + u->imm; if (!u->m) at = to;
        if (!IN_RAM(at, 4) && !(u->sh < 5 && IN_FLASH(at))) { cy--; goto slow; }
        uint8_t* p = IN_FLASH(at) ? rofs + (at - 0x10000000u) : mem + (at - 0x20000000u);
        switch (u->sh) {
          case 0: r[u->d] = *(uint32_t UNALIGNED*)p; break; case 1: r[u->d] = *p; break; case 2: r[u->d] = *(uint16_t UNALIGNED*)p; break;
          case 3: r[u->d] = (uint32_t)(int32_t)*(int8_t*)p; break; case 4: r[u->d] = (uint32_t)(int32_t)*(int16_t UNALIGNED*)p; break;
          case 5: *(uint32_t UNALIGNED*)p = r[u->d]; break; case 6: *p = (uint8_t)r[u->d]; break; case 7: *(uint16_t UNALIGNED*)p = (uint16_t)r[u->d]; break;
        }
        if (u->sh < 5) late = BY_LOAD | 1u << u->d; else if (UNLIKELY(ram_pages[(at - 0x20000000u) >> 12] != 0)) forget_ram(at - 0x20000000u, 4);
        r[u->n] = to; NEXT
      }
      case LDRD: case STRD: {
        uint32_t at = r[u->n], to = at + u->imm; if (u->sh & 1) at = to;
        bool load = op == LDRD;
        if ((!IN_RAM(at, 8) && !(load && IN_FLASH(at))) || at & 3) { cy--; goto slow; }
        uint32_t* p = (uint32_t*)(IN_FLASH(at) ? rofs + (at - 0x10000000u) : mem + (at - 0x20000000u));
        if (load) { uint32_t x = p[0], y = p[1]; r[u->d] = x; r[u->m] = y; late = BY_LOAD | 1u << u->m; }
        else { p[0] = r[u->d]; p[1] = r[u->m]; if (UNLIKELY(ram_pages[(at - 0x20000000u) >> 12] != 0)) forget_ram(at - 0x20000000u, 8); }
        if (u->sh & 2) r[u->n] = to;
        cy++; NEXT
      }
      case TBB: case TBH: {
        uint32_t at = (u->n == 15 ? u->imm : r[u->n]) + (op == TBH ? r[u->m] << 1 : r[u->m]), k;
        if (IN_FLASH(at)) k = op == TBH ? *(uint16_t UNALIGNED*)(rofs + (at - 0x10000000u)) : rofs[at - 0x10000000u];
        else if (IN_RAM(at, 2)) k = op == TBH ? *(uint16_t UNALIGNED*)(mem + (at - 0x20000000u)) : mem[at - 0x20000000u];
        else { cy--; goto slow; }
        cy += 3; GO(u->imm + 2 * k)
      }
#endif

      // Jumps. The Cortex-M33 can run a jump together with the short instruction before it.
#define PAIR(bad) if (M33) { if (folded != last && u - last == 1 && !(last->attr & (bad))) folded = u; else { folded = 0; cy++; } } else cy++
#define JUMP_IF(name, yes) case name: if (yes) { PAIR(WIDE | SETS_FLAGS); GO(u->imm) } if (M33) { if (folded != last && !(last->attr & WIDE)) { cy--; folded = u; } else folded = 0; } NEXT
      JUMP_IF(BEQ, !zr) JUMP_IF(BNE, zr) JUMP_IF(BCS, c) JUMP_IF(BCC, !c) JUMP_IF(BMI, nr >> 31) JUMP_IF(BPL, !(nr >> 31)) JUMP_IF(BVS, v) JUMP_IF(BVC, !v)
      JUMP_IF(BHI, c && zr) JUMP_IF(BLS, !c || !zr) JUMP_IF(BGE, nr >> 31 == v) JUMP_IF(BLT, nr >> 31 != v) JUMP_IF(BGT, zr && nr >> 31 == v) JUMP_IF(BLE, !zr || nr >> 31 != v)
      case B: PAIR(WIDE); GO(u->imm)
      case BX: { uint32_t to = r[u->m]; if (SPECIAL(to)) { cy--; goto slow; } if (u->sh) cy++; else PAIR(WIDE); GO(to & ~1u) }
      case BL_REG: { uint32_t to = r[u->m]; r[14] = u->imm; cy++; GO(to & ~1u) }
      case BL: r[14] = (PC + 4) | 1; MORE(1, 2); GO(u->imm)
#if M33
      case B_W: cy++; GO(u->imm)
      case B_COND_W: if (conditionPassed_fast(u->d, nr, zr, c, v)) { cy++; GO(u->imm) } NEXT
      case CBZ: if (!r[u->n]) { cy++; GO(u->imm) } NEXT
      case CBNZ: if (r[u->n]) { cy++; GO(u->imm) } NEXT
#endif
      default: cy--; goto slow;
    }
  }

  // The emulator's own core does one instruction (or enters an interrupt).
slow:
  npc = PC;
slow_here: {
    PUT_FLAGS; r[15] = npc; core->cycles = cy; steps_slow++;
    if (UNLIKELY(is_watched(npc))) {
      sync(cy); now_core(core == cores[1]); uint32_t to = saw(core == cores[1], npc, r);
      if (to) { cy = core->cycles; npc = to & ~1u; late = 0; if (leave || cy >= limit) { u = 0; goto save; } goto far; }
    }
#if M33
    Entry* here = page_of(npc); if (here) here += 1 + ((npc & (PAGE - 1)) >> 1);
    if (here && here->op == COND && !M33Registers_itState_get(core->regs)) M33Registers_itState_set(core->regs, here->it);
    core->lastFolded = folded == last; core->lastOpcode = last->attr & WIDE ? 0xf000 : last->attr & SETS_FLAGS ? 0 : 0xbf00;
    core->lastPC = late & JUMPED ? npc ^ 0x4000 : npc - (last->attr & WIDE ? 4 : 2);
    if (!side->odd) {
      core->loadDest = NO_LOAD_DEST; core->lateLo = core->lateHi = NO_DCP_REG; core->lateSkipsDcp = false;
      uint32_t regs = late & 0xffff;
      if (regs && late & BY_LOAD) core->loadDest = __builtin_ctz(regs);
      else if (regs) { core->lateLo = __builtin_ctz(regs); regs &= regs - 1; if (regs) core->lateHi = __builtin_ctz(regs); }
    }
    sync(cy); now_core(core == cores[1]);
    CortexM33Core_executeInstruction(core);
    after_slow(core == cores[1]);
    uint32_t to = r[15] & ~1u;
    late = 0; side->odd = false;
    if (core->loadDest < 16) late = BY_LOAD | 1u << core->loadDest;
    if (core->lateLo < 16) late |= 1u << core->lateLo;
    if (core->lateHi < 16) late |= 1u << core->lateHi;
    if (core->lateHi == LATE_FLAGS || (core->lateLo < 16 && core->lateSkipsDcp)) side->odd = true;
    if (here && core->lastPC == (int32_t)npc) { last = here; folded = core->lastFolded ? here : 0; if (here->op == DECODE) decode(here, npc, false); }
    if (to != npc + (code16(npc) >= 0xe800 ? 4 : 2)) late |= JUMPED;
#else
    // The emulator's own core does not know the functions of our boot ROM and would jump over one. An interrupt that waits comes first, as always.
    if (UNLIKELY(npc < rom_size && code16(npc) >> 8 == 0xde)) {
      if (!core->interruptsUpdated || !CortexM0Core_checkForInterrupts(core)) goto rom_here;
      core->cycles += 15; cy = core->cycles; npc = r[15] & ~1u; GET_FLAGS
      goto slow_here;
    }
    sync(cy); now_core(core == cores[1]);
    int before = core->IPSR;
    CortexM0Core_executeInstruction(core);
    if (core->IPSR && core->IPSR != before) core->cycles += 15; // the emulator does not count the way into an interrupt
    after_slow(core == cores[1]);
    uint32_t to = r[15] & ~1u;
#endif
    cy = core->cycles; npc = to; GET_FLAGS
    if (core->waiting || leave || cy >= limit) { u = 0; goto save; }
    if (core->interruptsUpdated || side->odd) goto slow_here;
    goto far;
  }
#if !M33
rom_call: { // a function of our own boot ROM, written in C
    npc = PC; PUT_FLAGS; core->cycles = cy;
rom_here:
    sync(cy); now_core(core == cores[1]);
    npc = rom_call(core, code16(npc) & 255, npc) & ~1u;
    after_slow(core == cores[1]);
    cy = core->cycles; GET_FLAGS
    if (core->waiting || leave || cy >= limit || core->interruptsUpdated) { u = 0; goto save; }
    goto far;
  }
#endif
out:
  npc = PC;
save:
  PUT_FLAGS; r[15] = npc; core->cycles = cy;
#if M33
  if (u && u->op == COND) M33Registers_itState_set(core->regs, u->it);
#endif
  side->last = last; side->folded = folded; side->late = late;
}
#undef GET_FLAGS
#undef PUT_FLAGS
#undef HANDLER
#undef SPECIAL
#undef PRIMASK_OF
#undef WAITING_IRQ
#undef IO_CYCLES
