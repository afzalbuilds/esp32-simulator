// The PIO blocks. The emulator steps every state machine in every cycle of the chip. Most of these steps only count: a slow
// clock, a delay, a program that waits for data, or a loop that counts down (Servo and tone() do that all the time). We look how
// long nothing can happen and jump over that time. chip.c includes this file twice, once for each chip.

#ifndef PIO_COMMON
#define PIO_COMMON
#define FOREVER (1ll << 40)
/** What we know about one state machine. */
typedef struct {
  uint32_t seen;                    // it waits, and this was the number of the world when it looked last
  // the loop it is perhaps in: since the start of the loop it only changed X or Y
  bool known, bad, pin, set_x, set_y; int8_t head; uint32_t x0, y0; int64_t ticks, limit_x, limit_y; int32_t osr, osr_count;
  // the loop we jump over
  bool active; int8_t reg; int64_t n, left, done;
} Look;
static Look looks[12];
/** Changes with everything that a waiting state machine can see: a pin, a flag, a register. */
static uint32_t world = 1;
/** The PIO blocks are simulated up to this cycle, and nothing happens in them before the other one. */
static int64_t pio_at, pio_quiet;
static bool pio_busy;
static int64_t steps_pio;
#define LOWER(a, b) ((b) < (a) ? (void)((a) = (b)) : (void)0)
#endif

/** How many ticks of its own clock this state machine only counts. */
static inline int64_t NAME(ticks_left)(STATE* s, Look* l) {
  return s->waiting ? (l->seen == world ? FOREVER : s->remainingDelay) : l->active ? l->left - l->done : s->remainingDelay;
}
/** The same in cycles of the chip. */
static inline int64_t NAME(quiet)(STATE* s, Look* l) {
  if (!s->_enabled) return FOREVER;
  if (s->clockDiv < 256) return 0;
  int64_t ticks = NAME(ticks_left)(s, l);
  if (ticks >= FOREVER || s->clockDiv == 256) return ticks;
  int64_t left = (ticks + 1) * s->clockDiv - s->curClockPhase;
  return left <= 0 ? 0 : (left + 255) / 256 - 1;
}
static inline void NAME(skip)(STATE* s, Look* l, int64_t cycles) {
  if (!s->_enabled || s->clockDiv < 256) return;
  int64_t ticks = cycles;
  if (s->clockDiv != 256) { int64_t phase = s->curClockPhase + cycles * 256; ticks = phase / s->clockDiv; s->curClockPhase = (int32_t)(phase - ticks * s->clockDiv); }
  if (l->active) l->done += ticks;
  else if (s->remainingDelay > 0) s->remainingDelay = ticks >= s->remainingDelay ? 0 : s->remainingDelay - (int32_t)ticks;
}
/** Ends the jump over a loop: puts the registers to what they are now. */
static void NAME(land)(STATE* s, Look* l) {
  if (!l->active) return;
  int64_t rounds = l->done / l->n, rest = l->done % l->n; int32_t phase = s->curClockPhase;
  if (l->reg == 1) s->x = (int32_t)((uint32_t)s->x - (uint32_t)rounds); else if (l->reg == 2) s->y = (int32_t)((uint32_t)s->y - (uint32_t)rounds);
  for (; rest > 0; rest--) { if (s->clockDiv > 256) s->curClockPhase = s->clockDiv - 256; SM_STEP(s); }
  s->curClockPhase = phase; l->active = l->known = false;
}
/** One real cycle of one state machine. Returns whether somebody else can see what it did. */
static bool NAME(one)(STATE* s, Look* l) {
  if (l->active) { if (l->done < l->left) { NAME(skip)(s, l, 1); return false; } NAME(land)(s, l); }
  int32_t before = s->cycles; bool waited = s->waiting, delayed = s->remainingDelay > 0;
  uint32_t x = s->x, y = s->y; int32_t pins = s->pio->pinValues, dirs = s->pio->pinDirections;
  SM_STEP(s); steps_pio++;
  if (s->cycles == before) return false;
  l->ticks++;
  if (waited || s->waiting) { l->known = false; if (waited && s->waiting) { if (!delayed) l->seen = world; return false; } return pins != s->pio->pinValues || dirs != s->pio->pinDirections; }
  if (delayed) return false;
  // It did one instruction. Is it part of a loop that only counts?
  uint32_t w = s->pio->instructions[s->pc], op = w >> 13, to = w >> 5 & 7, from = w & 7; bool shown = pins != s->pio->pinValues || dirs != s->pio->pinDirections;
  if (l->known) {
    if (shown || s->execValid) l->bad = true;
    if (op == 0) {
      if (to == 1 || to == 2) LOWER(l->limit_x, x ? (int64_t)x - 1 : 0);
      else if (to == 3 || to == 4) LOWER(l->limit_y, y ? (int64_t)y - 1 : 0);
      else if (to == 5) { LOWER(l->limit_x, x == y ? 0 : x > y ? (int64_t)x - y - 1 : (int64_t)x); LOWER(l->limit_y, x == y ? 0 : y > x ? (int64_t)y - x - 1 : (int64_t)y); }
      else if (to == 6) l->pin = true;
    } else if (op == 7) { if (to == 1) l->set_x = true; else if (to == 2) l->set_y = true; else if (to != 0 && to != 4) l->bad = true; }
    else if (op == 5 && !(w >> 3 & 3) && (to == 1 || to == 2)) { if (from != to) { if (from == 3 || from == 6 || from == 7) { if (to == 1) l->set_x = true; else l->set_y = true; } else l->bad = true; } }
    else l->bad = true;
  }
  int next = s->nextPC & 31;
  if (next == l->head && l->known) {
    uint32_t dx = l->x0 - (uint32_t)s->x, dy = l->y0 - (uint32_t)s->y; int64_t rounds = 0; l->reg = 0;
    if (!l->bad && l->osr == s->outputShiftReg && l->osr_count == s->outputShiftCount) {
      if (!dx && !dy) rounds = 1 << 30; else if (dx == 1 && !dy && !l->set_x) { rounds = l->limit_x; l->reg = 1; } else if (dy == 1 && !dx && !l->set_y) { rounds = l->limit_y; l->reg = 2; }
    }
#ifdef PIO_EVERY_STEP // only for tests: no jump over loops
    rounds = 0;
#endif
    if (rounds > 1) { l->active = true; l->n = l->ticks; l->left = rounds * l->ticks; l->done = 0; l->seen = world; return shown; }
  }
  if (next == l->head || next <= s->pc) {
    l->head = next; l->known = true; l->bad = l->pin = l->set_x = l->set_y = false; l->x0 = s->x; l->y0 = s->y; l->ticks = 0;
    l->limit_x = l->limit_y = FOREVER; l->osr = s->outputShiftReg; l->osr_count = s->outputShiftCount;
  }
  return shown;
}

/** Brings the PIO blocks to the cycle `to`. The clock of the chip is there already. */
static NOINLINE void NAME(pio_run)(CHIP* chip, int64_t to) {
  if (pio_busy) return;
  pio_busy = true;
  const double now = clk->nanosCounter; int64_t next;
  const int count = chip->pioActiveSmCount;
  for (int i = 0; i < PIOS; i++) chip->pio[i]->irqDeferred = true;
  for (;;) {
    next = FOREVER;
    for (int i = 0; i < count; i++) {
      STATE* s = chip->pioActiveSms[i]; Look* l = &looks[i];
      if (l->active && (l->done >= l->left || (l->pin && l->seen != world))) NAME(land)(s, l);
      int64_t q = NAME(quiet)(s, l); if (q < next) next = q;
    }
    int64_t jump = to - pio_at; if (next < jump) jump = next;
    if (jump > 0) { for (int i = 0; i < count; i++) NAME(skip)(chip->pioActiveSms[i], &looks[i], jump); pio_at += jump; next -= jump; }
    if (pio_at >= to) break;
    clk->nanosCounter = now - (double)(to - pio_at) * cycle_ns; // the time that a pin of this cycle gets
    bool acted = false;
    for (int i = 0; i < count; i++) if (NAME(one)(chip->pioActiveSms[i], &looks[i])) acted = true;
    for (int i = 0; i < chip->pioActivePioCount; i++) PIO_PINS(chip->pioActivePios[i]);
    for (int i = 0; i < PIOS; i++) if (chip->pio[i]->irqNext) { PIO_IRQS(chip->pio[i]); acted = true; }
    if (acted) world++;
    pio_at++;
  }
  for (int i = 0; i < PIOS; i++) { chip->pio[i]->irqDeferred = false; if (chip->pio[i]->irqNext) PIO_IRQS(chip->pio[i]); }
  clk->nanosCounter = now; pio_quiet = pio_at + next; pio_busy = false;
}
/** Before the program (or DMA) touches a register of a PIO block: the registers get their real values. */
static void NAME(pio_open)(CHIP* chip) {
  world++;
  if (pio_busy) return;
  if (pio_at < synced) NAME(pio_run)(chip, synced);
  for (int i = 0; i < chip->pioActiveSmCount; i++) NAME(land)(chip->pioActiveSms[i], &looks[i]);
  for (int i = 0; i < 12; i++) looks[i].known = false;
  pio_quiet = 0;
}
