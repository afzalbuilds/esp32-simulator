// What ends the sleep of a core, and who gets a lock. The emulator was wrong in both, and every lock is made of them.
//
// Sleep, from the manuals of Arm for both cores:
// - WFE ends with an event, or with an interrupt that the program would take now. One that PRIMASK, BASEPRI or the running interrupt holds back does not end it.
// - WFI ends with an interrupt too, and there PRIMASK does not count: the core wakes up, and the interrupt still waits. An event does not end it.
// - SEV is an event for both cores, the own one too. When nobody sleeps, the event waits for the next WFE.
// So a sketch that calls delayMicroseconds() with its interrupts off sleeps for ever, as on the real board: it waits for the interrupt of a timer.

static bool for_interrupt[2]; // what the core sleeps with: WFE or WFI

/** Is there an interrupt that ends the sleep of this core? */
static bool chip_wanted(void* core) {
  bool wfi = for_interrupt[core == cores[1]];
  if (kind) {
    CortexM33Core* c = core; M33Registers* r = c->regs; M33CoreState* s = CortexM33Core_ppb(c);
#define LEVEL(n) CortexM33Core_exceptionPriority(c, n)
    int number = M33Registers_ipsr_get(r), now = number ? LEVEL(number) : 256;
    if (r->basepri && r->basepri < now) now = r->basepri;
    if (r->primask && !wfi && now > 0) now = 0;
    if (r->faultmask && now > -1) now = -1;
    if ((s->pendingNMI && LEVEL(EXC_NMI) < now) || (c->pendingSVCall && LEVEL(EXC_SVCALL) < now) || (s->pendingPendSV && LEVEL(EXC_PENDSV) < now) || (s->pendingSystick && LEVEL(EXC_SYSTICK) < now)) return true;
    for (int bank = 0; bank < 2; bank++) for (uint32_t list = s->nvicPending[bank] & s->nvicEnabled[bank]; list; list &= list - 1) if (LEVEL(EXC_EXTERNAL + bank * 32 + __builtin_ctz(list)) < now) return true;
#undef LEVEL
    return false;
  }
  CortexM0Core* c = core;
#define LEVEL(n) CortexM0Core_exceptionPriority(c, n)
  int now = c->IPSR ? LEVEL(c->IPSR) : LOWEST_PRIORITY;
  if (c->PM && !wfi && now > 0) now = 0;
  if (c->pendingNMI || (c->pendingSVCall && LEVEL(EXC_SVCALL) < now) || (c->pendingPendSV && LEVEL(EXC_PENDSV) < now) || (c->pendingSystick && LEVEL(EXC_SYSTICK) < now)) return true;
  for (int level = 0; level < now; level++) if (c->pendingInterrupts & c->enabledInterrupts & c->interruptPriorities[level]) return true;
#undef LEVEL
  return false;
}
#define WAITS(core) (*(kind ? &((CortexM33Core*)(core))->waiting : &((CortexM0Core*)(core))->waiting))
/** WFE without an event, or WFI: does the core sleep now? */
static bool chip_rest(void* core, bool wfi) { for_interrupt[core == cores[1]] = wfi; return !chip_wanted(core); }
/** An interrupt came. */
static void chip_wake(void* core) { if (WAITS(core) && chip_wanted(core)) WAITS(core) = false; }
/** An event came. */
static void chip_event(void* core) {
  if (WAITS(core) && !for_interrupt[core == cores[1]]) WAITS(core) = false;
  else if (kind) ((CortexM33Core*)core)->eventRegistered = true; else ((CortexM0Core*)core)->eventRegistered = true;
}

// The locks of the RP2350 are LDREX and STREX. LDREX reserves the 16 bytes around its address for its core. A write of the other core, or of DMA, ends that, and then
// STREX fails and the program tries again. The emulator had only a flag for each core, and nobody else cleared it: when the turn of a core ended between the two
// instructions, both cores got the lock. The end of a reservation is an event for its core, also when its own STREX ends it. The mutexes of the Pico SDK need that.
// The fast core does not look at every write. What the other core does with the instructions for locks is known at once, and a usual write shows when the turn
// comes back: the 16 bytes are not the same any more.
typedef struct { uint32_t at; uint8_t was[16]; } Reserved;
static Reserved reserved[2];
#define RESERVED(i) (((CortexM33Core*)cores[i])->exclusiveOpen)
static void chip_reserve(void* core, uint32_t at) { reserved[core == cores[1]].at = at & ~15u; }
static void reserved_end(int i) { RESERVED(i) = false; chip_event(cores[i]); }
static inline void chip_stored(void* core, uint32_t at) { int other = core != cores[1]; if (UNLIKELY(RESERVED(other)) && reserved[other].at == (at & ~15u)) reserved_end(other); }
/** The turn of this core ends, or it comes back. */
static inline uint8_t* reserved_bytes(int i) { uint32_t at = reserved[i].at - 0x20000000u; return at <= ram_size - 16 ? ram + at : 0; }
static inline void reserved_keep(int i) { if (UNLIKELY(kind && RESERVED(i)) && reserved_bytes(i)) memcpy(reserved[i].was, reserved_bytes(i), 16); }
static inline void reserved_look(int i) { if (UNLIKELY(kind && RESERVED(i)) && reserved_bytes(i) && memcmp(reserved[i].was, reserved_bytes(i), 16)) reserved_end(i); }
