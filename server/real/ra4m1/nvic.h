// Interrupts and faults of the Cortex-M4, and its own registers at 0xe000e000: NVIC, SysTick, SCB, the cycle counter.
// Numbers of exceptions: 3 HardFault, 4 to 6 the other faults, 11 SVC, 14 PendSV, 15 SysTick, 16 and more: the 32 interrupts of the ICU.
#define LINES 48
static uint64_t pending, enabled, active; static uint8_t priority[LINES]; // enabled: only for the interrupts of the ICU
static uint32_t vtor, group_bits, ccr, shcsr, cfsr, hfsr, mmfar, bfar, cpacr, demcr, dwt_ctrl, scr;
static uint32_t syst_load, syst_ctrl; static int64_t syst_zero; static bool syst_flag; // syst_zero: the cycle at which the counter is 0 next
static int64_t cyccnt_off;
static bool locked_up, reset_wanted; static int faults_seen; static uint32_t seen_pc, seen_at, seen_lr; static int seen_what;
static bool still_wanted(int line);    // is the event of this interrupt still marked in the ICU?

static inline int group_of(int p) { return group_bits >= 7 ? 0 : p >> (group_bits + 1) << (group_bits + 1); } // group_bits: AIRCR.PRIGROUP
/** The priority of what runs now. Only something with a smaller number can come between. */
static int running(void) {
  int p = 256;
  for (uint64_t rest = active; rest; rest &= rest - 1) { int n = __builtin_ctzll(rest), q = n == 2 ? -2 : n == 3 ? -1 : group_of(priority[n]); if (q < p) p = q; }
  if (m.basepri && group_of(m.basepri) < p) p = group_of(m.basepri);
  if (m.primask && p > 0) p = 0;
  if (m.faultmask && p > -1) p = -1;
  return p;
}
static int best(void) {
  int found = 0, p = 256; uint64_t rest = pending & (enabled | 0xffff);
  for (; rest; rest &= rest - 1) { int n = __builtin_ctzll(rest), q = n == 2 ? -2 : n == 3 ? -1 : priority[n]; if (q < p) { p = q; found = n; } }
  return found;
}
static void pend(int n) { pending |= 1ull << n; attention = true; }
static void call_supervisor(void) { pend(11); }

static void push_frame(uint32_t back_to) {
  bool fp = m.control & 4; uint32_t size = fp ? 0x68 : 0x20, sp = m.r[13], odd = sp & 4 && ccr & 0x200 ? 1 : 0, at = ((sp - size) & ~(odd ? 4u : 0u)), x = get_xpsr() | odd << 9;
  uint32_t frame[8] = { m.r[0], m.r[1], m.r[2], m.r[3], m.r[12], m.r[14], back_to, x };
  int old = fault; fault = 0;
  for (int i = 0; i < 8; i++) st(at + 4 * i, frame[i], 4);
  if (fp) { for (int i = 0; i < 16; i++) st(at + 32 + 4 * i, m.s[i], 4); st(at + 96, m.fpscr, 4); }
  if (fault) { locked_up = true; seen_at = at; }                         // no memory for the stack
  fault = old; m.r[13] = at;
}
static void enter(int n) {
  bool psp = on_psp(), handler = m.ipsr, fp = m.control & 4;
  pending &= ~(1ull << n); active |= 1ull << n;
  push_frame(m.r[15]); m.it = 0;
  m.r[14] = 0xffffffe1u | (fp ? 0 : 16) | (handler ? 0 : 8) | (psp ? 4 : 0);
  if (psp) { uint32_t sp = m.r[13]; m.r[13] = m.other_sp; m.other_sp = sp; }
  m.ipsr = n; m.control &= ~4u; m.open = false; m.asleep = false; m.event = true;
  uint32_t to = ld(vtor + 4 * n, 4); m.r[15] = to & ~1u; m.cycles += 12;
  if (!(to & 1)) set_fault(BAD_STATE, to, 0);
}
/** The end of an interrupt. how: the special address that the program jumped to. */
static void leave_exception(uint32_t how) {
  int n = m.ipsr; active &= ~(1ull << n); if (n != 2) m.faultmask = 0;
  if (n >= 16 && still_wanted(n - 16)) pend(n);
  bool psp = how & 4, thread = how & 8, fp = !(how & 16);
  if (psp) { uint32_t sp = m.r[13]; m.r[13] = m.other_sp; m.other_sp = sp; }
  uint32_t at = m.r[13], frame[8]; for (int i = 0; i < 8; i++) frame[i] = ld(at + 4 * i, 4);
  if (fp) { for (int i = 0; i < 16; i++) m.s[i] = ld(at + 32 + 4 * i, 4); m.fpscr = ld(at + 96, 4); }
  memcpy(m.r, frame, 16); m.r[12] = frame[4]; m.r[14] = frame[5]; m.r[15] = frame[6] & ~1u;
  uint32_t x = frame[7]; set_flags(x); m.ge = x >> 16 & 15; m.it = (x >> 25 & 3) | (x >> 10 & 63) << 2; if (!(m.it & 15)) m.it = 0;
  m.r[13] = (at + (fp ? 0x68 : 0x20)) | (x >> 9 & 1) << 2;
  m.ipsr = thread ? 0 : x & 511; m.control = (m.control & 1) | (psp && thread ? 2 : 0) | (fp ? 4 : 0);
  m.cycles += 10; m.open = false; m.event = true; attention = true;
  if (thread && scr & 2) m.asleep = true;
}
/** Something went wrong in the program. The faults with their own number are usually off, and then it is a HardFault. */
static void take_fault(void) {
  int what = fault, n = 6; fault = 0;
#ifdef LOG_UNKNOWN
  printf("fault %d at pc %x, address %x, lr %x, %lld cycles\n", what, fault_pc, fault_at, m.r[14], (long long)m.cycles);
#endif
  if (!faults_seen++) { seen_what = what; seen_pc = fault_pc; seen_at = fault_at; seen_lr = m.r[14]; }      // the first mistake is the interesting one
  if (what == STOPPED) { hfsr |= 0x80000000u; n = 3; }
  else if (what == BUS_ERROR) { cfsr |= 0x8200; bfar = fault_at; n = 5; }
  else cfsr |= what == BAD_INSTRUCTION ? 0x10000 : what == BAD_STATE ? 0x20000 : what == NO_FPU ? 0x80000 : what == UNALIGNED_ACCESS ? 0x1000000 : 0x2000000;
  int now = running();
  if (n != 3 && (!(shcsr >> (n == 5 ? 17 : 18) & 1) || group_of(priority[n]) >= now)) { n = 3; hfsr |= 0x40000000; }
  m.r[15] = fault_pc;
  if (now <= -1 || (n == 3 && active & 8)) { locked_up = true; return; }
  enter(n);
}
/** Lets an interrupt in, when one is allowed now. */
static void take_exceptions(void) {
  int n = best(); if (!n) return;
  int p = n == 2 ? -2 : n == 3 ? -1 : group_of(priority[n]);
  if (m.asleep) { uint32_t mask = m.primask; m.primask = 0; if (p < running()) m.asleep = false; m.primask = mask; } // PRIMASK does not keep it asleep
  if (p < running()) enter(n);
}

// ---- SysTick ----
static int64_t syst_left(void) { return syst_ctrl & 1 ? syst_zero - m.cycles : syst_zero; }
static void syst_fire(void) { syst_flag = true; if (syst_ctrl & 2) pend(15); syst_zero += syst_load + 1; set_alarm(A_SYSTICK, syst_load ? syst_zero : NEVER); }

// ---- the registers ----
static uint32_t ppb_read(uint32_t at) {
  if (at >= 0xe000e100u && at < 0xe000e500u) {
    uint32_t i = at & 0x7c;
    if (at >= 0xe000e400u) return at - 0xe000e400u < 32 ? *(uint32_t UNALIGNED*)(priority + 16 + (at & 28)) : 0;
    if (i) return 0;
    switch (at >> 7 & 15) { case 2: case 3: return (uint32_t)(enabled >> 16); case 4: case 5: return (uint32_t)(pending >> 16); case 6: return (uint32_t)(active >> 16); }
    return 0;
  }
  switch (at) {
    case 0xe0001000u: return dwt_ctrl | 0x40000000; case 0xe0001004u: return (uint32_t)(m.cycles - cyccnt_off);
    case 0xe000e004u: return 0;
    case 0xe000e010u: { uint32_t x = syst_ctrl | (uint32_t)syst_flag << 16; syst_flag = false; return x; }
    case 0xe000e014u: return syst_load; case 0xe000e018u: return (uint32_t)syst_left(); case 0xe000e01cu: return 0;
    case 0xe000ed00u: return 0x410fc241;
    case 0xe000ed04u: { int n = best(); return m.ipsr | (__builtin_popcountll(active) < 2 ? 1 << 11 : 0) | (uint32_t)n << 12 | (pending >> 16 ? 1 << 22 : 0) | (uint32_t)(pending >> 15 & 1) << 26 | (uint32_t)(pending >> 14 & 1) << 28; }
    case 0xe000ed08u: return vtor; case 0xe000ed0cu: return 0xfa050000u | group_bits << 8; case 0xe000ed10u: return scr; case 0xe000ed14u: return ccr;
    case 0xe000ed18u: return *(uint32_t*)(priority + 4); case 0xe000ed1cu: return *(uint32_t*)(priority + 8); case 0xe000ed20u: return *(uint32_t*)(priority + 12);
    case 0xe000ed24u: return shcsr; case 0xe000ed28u: return cfsr; case 0xe000ed2cu: return hfsr; case 0xe000ed34u: return mmfar; case 0xe000ed38u: return bfar;
    case 0xe000ed88u: return cpacr; case 0xe000edf0u: return 0; case 0xe000edfcu: return demcr;
    case 0xe000ed90u: return 0x800;           // the memory protection unit has eight regions. Nobody checks them here
    case 0xe000ef34u: return 0xc0000000u;
    case 0xe000ef40u: return 0x10110021; case 0xe000ef44u: return 0x11000011;
  }
  return 0;
}
static void ppb_write(uint32_t at, uint32_t x) {
  if (at >= 0xe000e100u && at < 0xe000e500u) {
    uint64_t bits = (uint64_t)x << 16;
    if (at >= 0xe000e400u) { if (at - 0xe000e400u < 32) *(uint32_t UNALIGNED*)(priority + 16 + (at & 28)) = x & 0xf0f0f0f0; }
    else if (at & 0x7c) return;
    else switch (at >> 7 & 15) { case 2: enabled |= bits; break; case 3: enabled &= ~bits; break; case 4: pending |= bits; break; case 5: pending &= ~bits; for (uint32_t rest = x; rest; rest &= rest - 1) if (still_wanted(__builtin_ctz(rest))) pending |= 1ull << (16 + __builtin_ctz(rest)); break; }
    attention = true; return;
  }
  switch (at) {
    case 0xe0001000u: dwt_ctrl = x; break;
    case 0xe0001004u: cyccnt_off = m.cycles - x; break;
    case 0xe000e010u: {
      if ((x ^ syst_ctrl) & 1) { int64_t left = syst_left(); syst_ctrl = x & 7; syst_zero = x & 1 ? m.cycles + (left ? left : syst_load + 1) : left; }
      syst_ctrl = x & 7; set_alarm(A_SYSTICK, x & 1 && syst_load ? syst_zero : NEVER); break;
    }
    case 0xe000e014u: syst_load = x & 0xffffff; break;
    case 0xe000e018u: syst_flag = false; syst_zero = syst_ctrl & 1 ? m.cycles + syst_load + 1 : 0; if (syst_ctrl & 1 && syst_load) set_alarm(A_SYSTICK, syst_zero); break;
    case 0xe000ed04u: if (x >> 28 & 1) pend(14); if (x >> 27 & 1) pending &= ~(1ull << 14); if (x >> 26 & 1) pend(15); if (x >> 25 & 1) pending &= ~(1ull << 15); if (x >> 31) pend(2); break;
    case 0xe000ed08u: vtor = x & ~127u; break;
    case 0xe000ed0cu: if (x >> 16 != 0x5fa) break; group_bits = x >> 8 & 7; if (x & 4) { reset_wanted = true; attention = true; } break;
    case 0xe000ed10u: scr = x; break;
    case 0xe000ed14u: ccr = x; zero_stops = x & 16; break;
    case 0xe000ed18u: *(uint32_t*)(priority + 4) = x & 0xf0f0f0; break;
    case 0xe000ed1cu: *(uint32_t*)(priority + 8) = x & 0xf0000000; break;
    case 0xe000ed20u: *(uint32_t*)(priority + 12) = x & 0xf0f000f0; break;
    case 0xe000ed24u: shcsr = x; break; case 0xe000ed28u: cfsr &= ~x; break; case 0xe000ed2cu: hfsr &= ~x; break;
    case 0xe000ed88u: cpacr = x; m.fpu = (x >> 20 & 15) == 15; break;
    case 0xe000edfcu: demcr = x; break;
    case 0xe000ef00u: pend(16 + (x & 31)); break;
  }
}
/** These registers can be read and written in smaller parts too. */
static uint32_t own_read(uint32_t at, int size) { uint32_t x = ppb_read(at & ~3u) >> 8 * (at & 3); return size == 4 ? x : x & ((1u << 8 * size) - 1); }
static void own_write(uint32_t at, uint32_t x, int size) {
  if (size == 4) { ppb_write(at, x); return; }
  uint32_t w = at & ~3u, by = 8 * (at & 3), mask = ((1u << 8 * size) - 1) << by, old = w == 0xe000ed28u || (w >= 0xe000e100u && w < 0xe000e400u) ? 0 : ppb_read(w);
  ppb_write(w, (old & ~mask) | (x << by & mask));
}
