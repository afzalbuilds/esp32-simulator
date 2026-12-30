// The timers: AGT0 and AGT1 (16 bits, they count down; millis() uses AGT0), GPT0 to GPT7 (PWM, tone(), Servo), the watchdog, the calendar.

// ---- the clocks ----
static int bus_shift;                       // PCLKB, the clock of many parts, is so many times two slower than the processor
static void clocks_changed(void) { uint32_t s = IO32(0x4001e020); int b = (int)(s >> 8 & 7) - (int)(s >> 24 & 7); bus_shift = b < 0 ? 0 : b; }
#define HERTZ 48000000.0

// ---- AGT ----
#define AGT(n, off) (0x40084000 + 0x100 * (n) + (off))
static struct { int64_t zero; double tick; uint32_t reload, left; bool on; } agt[2];   // zero: the cycle when it goes below 0. left: the count while it stands
static double agt_tick(int n) {             // cycles for one step
  int mr1 = IO8(AGT(n, 9)) >> 4 & 7, cks = IO8(AGT(n, 10)) & 7;
  switch (mr1) { case 0: return 1 << bus_shift; case 1: return 8 << bus_shift; case 3: return 2 << bus_shift; case 5: return 0; default: return HERTZ / 32768 * (1 << cks); }   // 5: AGT1 counts how often AGT0 went below 0
}
static uint32_t agt_count(int n) {
  if (!agt[n].on || agt[n].tick == 0) return agt[n].left;
  int64_t left = agt[n].zero - m.cycles; return left <= 0 ? 0 : (uint32_t)((double)(left - 1) / agt[n].tick) & 0xffff;
}
static void agt_plan(int n) { set_alarm(A_AGT + n, agt[n].on && agt[n].tick ? agt[n].zero : NEVER); }
static void agt_from(int n, uint32_t count) { agt[n].left = count; agt[n].zero = m.cycles + (int64_t)((count + 1) * agt[n].tick); agt_plan(n); }
static void agt_below(int n) {
  IO8(AGT(n, 8)) |= 0x20; agt[n].left = agt[n].reload;
  raise_event(E_AGT + 3 * n);
  if (n == 0 && agt[1].on && agt[1].tick == 0) { if (agt[1].left) agt[1].left--; else agt_below(1); }
}
static void agt_fire(int n) { agt[n].zero += (int64_t)((agt[n].reload + 1) * agt[n].tick); agt_plan(n); agt_below(n); }
static uint32_t agt_read(uint32_t at, int size) { int n = at >> 8 & 1; if ((at & 0xff) == 0 && size == 2) return agt_count(n); return io_get(at, size); }
static void agt_write(uint32_t at, uint32_t x, int size) {
  int n = at >> 8 & 1;
  switch (at & 0xff) {
    case 0: agt[n].reload = x & 0xffff; agt_from(n, agt[n].reload); return;
    case 8: {
      uint32_t old = IO8(at), flags = old & x & 0xf0; bool go = x & 1; if (x & 4) { go = false; }
      if (go != agt[n].on) { if (go) { agt[n].tick = agt_tick(n); agt[n].on = true; agt_from(n, agt[n].left); } else { agt[n].left = agt_count(n); agt[n].on = false; if (x & 4) agt[n].left = agt[n].reload = 0xffff; agt_plan(n); } }
      IO8(at) = flags | (go ? 3 : 0); return;
    }
    default: io_put(at, x, size);
  }
}

// ---- GPT ----
#define GPT(n, off) (0x40078000 + 0x100 * (n) + (off))
enum { GTCR = 0x2c, GTUDDTYC = 0x30, GTIOR = 0x34, GTST = 0x3c, GTBER = 0x40, GTCNT = 0x48, CCRA = 0x4c, CCRB = 0x50, CCRC = 0x54, CCRE = 0x58, CCRD = 0x5c, CCRF = 0x60, GTPR = 0x64, GTPBR = 0x68 };
typedef struct {
  int64_t begin;                            // the cycle when this turn began, with the counter at 0 (or at the top, when it counts down)
  int shift; uint32_t count, top;           // one step has 2^shift cycles. count: while it stands. top: the last count of this turn
  bool on, down, hill, second; uint32_t match[2]; bool met[2];     // hill: it counts up and then down. second: it is on the way down
  bool level[2]; uint8_t force[2];          // the two outputs. force: 2 always LOW, 3 always HIGH
} Gpt;
static Gpt gpt[8];
static bool gpt_drives(int output) { uint32_t r = IO32(GPT(output >> 1, GTIOR)); return output & 1 ? r >> 24 & 1 : r >> 8 & 1; }
static bool gpt_level(int output) { Gpt* g = gpt + (output >> 1); int f = g->force[output & 1]; return g->on && f >= 2 ? f == 3 : g->level[output & 1]; }
static void gpt_pins_changed(int output) { for (int k = 0; k < 4 && pins_of_gpt[output][k] != 255; k++) if (function_of(pins_of_gpt[output][k]) == BY_GPT) pin_update(pins_of_gpt[output][k]); }
static uint32_t gpt_mask(int n) { return n < 2 ? 0xffffffff : 0xffff; }
static uint32_t gpt_count(int n) {
  Gpt* g = gpt + n; if (!g->on) return g->count;
  int64_t steps = (m.cycles - g->begin) >> g->shift; if (steps < 0) steps = 0;
  if (steps > g->top) steps = g->top;
  return g->down || g->second ? g->top - (uint32_t)steps : (uint32_t)steps;
}
static void gpt_do(int n, int side, int what) {   // 1 LOW, 2 HIGH, 3 the other level
  if (!what) return;
  gpt[n].level[side] = what == 3 ? !gpt[n].level[side] : what == 2; if (gpt_drives(2 * n + side)) gpt_pins_changed(2 * n + side);
}
static int gpt_action(int n, int side, int shift) { return IO32(GPT(n, GTIOR)) >> (16 * side + shift) & 3; }
/** The cycle of the next thing that this timer does. */
static void gpt_plan(int n) {
  Gpt* g = gpt + n; if (!g->on) { set_alarm(A_GPT + n, NEVER); return; }
  int64_t at = g->begin + (((int64_t)g->top + (g->hill ? 0 : 1)) << g->shift);
  for (int side = 0; side < 2; side++) if (!g->met[side] && g->match[side] <= g->top) {
    uint32_t steps = g->down || g->second ? g->top - g->match[side] : g->match[side];
    int64_t then = g->begin + (((int64_t)steps + (g->hill ? 0 : 1)) << g->shift); if (then < at) at = then;
  }
  set_alarm(A_GPT + n, at);
}
static void gpt_turn(int n) {               // a new turn: the prepared values become valid
  Gpt* g = gpt + n; uint32_t be = IO32(GPT(n, GTBER)), dty = IO32(GPT(n, GTUDDTYC));
  if (be >> 20 & 3 && !(be & 8)) IO32(GPT(n, GTPR)) = IO32(GPT(n, GTPBR));
  if (be >> 16 & 3 && !(be & 1)) { IO32(GPT(n, CCRA)) = IO32(GPT(n, CCRC)); if (be >> 17 & 1) IO32(GPT(n, CCRC)) = IO32(GPT(n, CCRD)); }
  if (be >> 18 & 3 && !(be & 1)) { IO32(GPT(n, CCRB)) = IO32(GPT(n, CCRE)); if (be >> 19 & 1) IO32(GPT(n, CCRE)) = IO32(GPT(n, CCRF)); }
  g->force[0] = dty >> 16 & 3; g->force[1] = dty >> 24 & 3;
  g->down = !(dty & 1) && !g->hill;
  g->top = IO32(GPT(n, GTPR)) & gpt_mask(n); g->match[0] = IO32(GPT(n, CCRA)) & gpt_mask(n); g->match[1] = IO32(GPT(n, CCRB)) & gpt_mask(n); g->met[0] = g->met[1] = false;
}
static void gpt_end_of_cycle(int n) { for (int side = 0; side < 2; side++) { int f = gpt[n].force[side]; int what = gpt_action(n, side, 2); if (what) gpt_do(n, side, what); else if (f >= 2) gpt_pins_changed(2 * n + side); } }
static void gpt_fire(int n) {
  Gpt* g = gpt + n;
  for (int side = 0; side < 2; side++) if (!g->met[side] && g->match[side] <= g->top) {
    uint32_t steps = g->down || g->second ? g->top - g->match[side] : g->match[side];
    if (g->begin + (((int64_t)steps + (g->hill ? 0 : 1)) << g->shift) > m.cycles) continue;
    g->met[side] = true; IO32(GPT(n, GTST)) |= 1u << side;
    gpt_do(n, side, gpt_action(n, side, 0)); raise_event(E_GPT + 8 * n + side);
  }
  int64_t end = g->begin + (((int64_t)g->top + (g->hill ? 0 : 1)) << g->shift);
  if (end <= m.cycles) {
    g->begin = end;
    if (g->hill && !g->second) { g->second = true; g->met[0] = g->met[1] = false; if ((IO32(GPT(n, GTCR)) >> 16 & 7) != 4) { bool d = g->down; gpt_turn(n); g->down = d; } IO32(GPT(n, GTST)) |= 0x40; raise_event(E_GPT + 8 * n + 6); }
    else {
      bool one = (IO32(GPT(n, GTCR)) >> 16 & 7) == 1, below = g->down || g->second; g->second = false; gpt_turn(n); gpt_end_of_cycle(n);
      IO32(GPT(n, GTST)) |= below ? 0x80 : 0x40; raise_event(E_GPT + 8 * n + (below ? 7 : 6));
      (void)one;                            // the driver stops a one-shot timer in its interrupt
    }
  }
  gpt_plan(n);
}
static void gpt_start(int n) {
  Gpt* g = gpt + n; if (g->on) return;
  uint32_t cr = IO32(GPT(n, GTCR)); int mode = cr >> 16 & 7; static const uint8_t shifts[8] = { 0, 2, 4, 6, 8, 10, 0, 0 };
  g->shift = shifts[cr >> 24 & 7]; g->hill = mode >= 4; g->second = false; uint32_t count = g->count;
  gpt_turn(n); g->on = true;
  g->begin = m.cycles - ((int64_t)(g->down ? g->top - count : count) << g->shift);
  for (int side = 0; side < 2; side++) { if (g->match[side] < count && !g->down) g->met[side] = true; if (count == 0) { int first = IO32(GPT(n, GTIOR)) >> (16 * side + 4) & 1; if (!gpt_action(n, side, 2) || g->hill) g->level[side] = first; else g->level[side] = gpt_action(n, side, 2) == 2; } gpt_pins_changed(2 * n + side); }
  IO32(GPT(n, GTCR)) |= 1; gpt_plan(n);
}
static void gpt_stop(int n) {
  Gpt* g = gpt + n; if (!g->on) return;
  g->count = gpt_count(n); g->on = false; IO32(GPT(n, GTCR)) &= ~1u;
  for (int side = 0; side < 2; side++) { uint32_t r = IO32(GPT(n, GTIOR)) >> 16 * side; if (!(r >> 7 & 1)) g->level[side] = r >> 6 & 1; gpt_pins_changed(2 * n + side); }
  gpt_plan(n);
}
static void gpt_clear(int n) { Gpt* g = gpt + n; g->count = 0; if (g->on) { g->begin = m.cycles; g->second = false; gpt_turn(n); gpt_end_of_cycle(n); gpt_plan(n); } }
/** An input of a timer: it remembers the count at an edge. Some programs start, stop and clear the timer with an edge too. */
static void gpt_input(int output, int level) {
  int n = output >> 1, side = output & 1, bits = (level ? 3 : 12) << (8 + 4 * side);
  if (gpt_drives(output)) return;
  if (IO32(GPT(n, 0x10)) & bits) gpt_start(n);
  for (int k = 0; k < 2; k++) if (IO32(GPT(n, 0x24 + 4 * k)) & bits) { IO32(GPT(n, CCRA + 4 * k)) = gpt_count(n); IO32(GPT(n, GTST)) |= 1u << k; raise_event(E_GPT + 8 * n + k); }
  if (IO32(GPT(n, 0x14)) & bits) gpt_stop(n);
  if (IO32(GPT(n, 0x18)) & bits) gpt_clear(n);
}
// An event through the ELC: it can start, stop or clear a timer, or keep its count. SoftwareSerial receives with it.
static void gpt_signal(int signals) {
  uint32_t bits = (uint32_t)signals << 16;
  for (int n = 0; n < 8; n++) {
    if (IO32(GPT(n, 0x10)) & bits) gpt_start(n);
    for (int k = 0; k < 2; k++) if (IO32(GPT(n, 0x24 + 4 * k)) & bits) { IO32(GPT(n, CCRA + 4 * k)) = gpt_count(n); IO32(GPT(n, GTST)) |= 1u << k; raise_event(E_GPT + 8 * n + k); }
    if (IO32(GPT(n, 0x14)) & bits) gpt_stop(n);
    if (IO32(GPT(n, 0x18)) & bits) gpt_clear(n);
  }
}
static uint32_t gpt_read(uint32_t at, int size) {
  int n = at >> 8 & 7; uint32_t x;
  switch (at & 0xfc) {
    case GTCNT: x = gpt_count(n); break;
    case 4: case 8: x = 0; for (int i = 0; i < 8; i++) x |= gpt[i].on << i; if ((at & 0xfc) == 8) x = ~x; break;
    case GTST: x = (IO32(at) & 0x7fff) | (gpt[n].second ? 0 : 0x8000); break;
    default: return io_get(at, size);
  }
  return size == 4 ? x : x >> 8 * (at & 3) & (size == 2 ? 0xffff : 0xff);
}
static void gpt_write(uint32_t at, uint32_t x, int size) {
  int n = at >> 8 & 7; Gpt* g = gpt + n; uint32_t off = at & 0xfc;
  if (off && IO32(GPT(n, 0)) & 1) return;    // GTWP: the registers are locked
  switch (off) {
    case 4: for (int i = 0; i < 8; i++) if (x >> i & 1) gpt_start(i); return;
    case 8: for (int i = 0; i < 8; i++) if (x >> i & 1) gpt_stop(i); return;
    case 0xc: for (int i = 0; i < 8; i++) if (x >> i & 1) gpt_clear(i); return;
    case GTST: IO32(at) &= x; return;
    case GTCNT: g->count = x & gpt_mask(n); if (g->on) { g->begin = m.cycles - ((int64_t)g->count << g->shift); gpt_plan(n); } return;
  }
  io_put(at, x, size);
  switch (off) {
    case GTCR: if (x & 1) { gpt_start(n); if (g->on) IO32(at) |= 1; } else gpt_stop(n); break;
    case GTIOR: gpt_pins_changed(2 * n); gpt_pins_changed(2 * n + 1); break;
    case GTUDDTYC: if (!g->on) { g->force[0] = x >> 16 & 3; g->force[1] = x >> 24 & 3; } break;
    case CCRA: case CCRB: if (g->on) { int side = off == CCRB; g->match[side] = x & gpt_mask(n); g->met[side] = g->match[side] < gpt_count(n) && !g->down; gpt_plan(n); } break;
    case GTPR: if (g->on) { gpt_count(n); g->top = x & gpt_mask(n); if (((m.cycles - g->begin) >> g->shift) > g->top) g->begin = m.cycles - ((int64_t)g->top << g->shift); gpt_plan(n); } break;
  }
}

// ---- the watchdog ----
static int wdt_step;
static void wdt_go(void) { static const int cks[16] = { 0, 2, 0, 0, 6, 0, 9, 11, 13, 0, 0, 0, 0, 0, 0, 7 }, tops[4] = { 1024, 4096, 8192, 16384 }; uint32_t c = IO16(0x40044202); int k = cks[c >> 4 & 15]; if (k) set_alarm(A_WDT, m.cycles + ((int64_t)tops[c & 3] << (k + bus_shift))); }
static void wdt_fire(void) {
  set_alarm(A_WDT, NEVER);
  if (IO8(0x40044206) & 0x80) { IO16(0x4001e0c0) |= 2; reset_wanted = true; attention = true; } else { IO16(0x40044204) |= 0x4000; raise_event(E_WDT); }
}
static void wdt_write(uint32_t at, uint32_t x, int size) {
  if (at == 0x40044200) { if (x == 0) wdt_step = 1; else if (x == 0xff && wdt_step) { wdt_step = 0; wdt_go(); } else wdt_step = 0; return; }
  io_put(at, x, size);
}

// ---- the calendar ----
static int64_t rtc_begin, rtc_seconds, rtc_told; static bool rtc_on;    // rtc_begin: the cycle at which rtc_seconds was right. The seconds count from 1 January 2000
#define RTC(off) (0x40044000 + (off))
static inline int from_bcd(int x) { return (x >> 4 & 15) * 10 + (x & 15); }
static inline int to_bcd(int x) { return x / 10 << 4 | x % 10; }
static int64_t days_until(int y, int mo, int d) { static const int16_t before[12] = { 0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334 }; if (mo < 1 || mo > 12) mo = 1; return y * 365 + (y + 3) / 4 + before[mo - 1] + (mo > 2 && y % 4 == 0) + d - 1; }
static int64_t rtc_now(void) { return rtc_seconds + (rtc_on ? (int64_t)((m.cycles - rtc_begin) / HERTZ) : 0); }
static void rtc_show(void) {                // puts the time into the registers
  int64_t s = rtc_now(), days = s / 86400; int left = (int)(s % 86400), y = 0, mo = 1;
  while (days >= 365 + (y % 4 == 0)) { days -= 365 + (y % 4 == 0); y++; }
  while (mo < 12 && days_until(y, mo + 1, 1) - days_until(y, 1, 1) <= days) mo++;
  int h = left / 3600; bool whole = IO8(RTC(0x24)) & 0x40;
  IO8(RTC(2)) = to_bcd(left % 60); IO8(RTC(4)) = to_bcd(left / 60 % 60); IO8(RTC(6)) = whole ? to_bcd(h) : to_bcd(h % 12) | (h >= 12 ? 0x40 : 0);
  IO8(RTC(10)) = to_bcd((int)(days - (days_until(y, mo, 1) - days_until(y, 1, 1)) + 1)); IO8(RTC(12)) = to_bcd(mo); IO16(RTC(14)) = to_bcd(y);
  IO8(RTC(0)) = rtc_on ? (int)(fmod((double)(m.cycles - rtc_begin), HERTZ) / (HERTZ / 128)) & 127 : 0;
}
static void rtc_take(void) {                // the program has written a time
  int h = IO8(RTC(6)); h = IO8(RTC(0x24)) & 0x40 ? from_bcd(h & 0x3f) : from_bcd(h & 0x1f) % 12 + (h & 0x40 ? 12 : 0);
  rtc_seconds = (days_until(from_bcd(IO16(RTC(14)) & 255), from_bcd(IO8(RTC(12)) & 31), from_bcd(IO8(RTC(10)) & 63)) * 24 + h) * 3600 + from_bcd(IO8(RTC(4)) & 127) * 60 + from_bcd(IO8(RTC(2)) & 127); rtc_begin = m.cycles;
}
static double rtc_period(void) { int pes = IO8(RTC(0x22)) >> 4; return pes < 6 ? 0 : pes == 15 ? 2 : 1.0 / (1 << (14 - pes)); }   // 6: 256 times in a second ... 14: once
static int64_t rtc_turn;                    // how many periods are over
static int64_t rtc_turns(void) { double every = rtc_period(); return every ? (int64_t)floor((m.cycles - rtc_begin) / (every * HERTZ)) : 0; }
static void rtc_plan(void) {
  rtc_turn = rtc_turns();
  int r = IO8(RTC(0x22)); double every = r & 4 ? rtc_period() : 0; if (r & 3 && (!every || every > 1)) every = 1;
  if (!rtc_on || !every) { set_alarm(A_RTC, NEVER); return; }
  double step = every * HERTZ; set_alarm(A_RTC, rtc_begin + (int64_t)((floor((m.cycles - rtc_begin) / step) + 1) * step + 0.5));
}
static void rtc_fire(void) {
  int r = IO8(RTC(0x22)); int64_t s = rtc_now();
  if (r & 4 && rtc_turns() != rtc_turn) raise_event(E_RTC_PERIOD);
  if (s != rtc_told) {
    rtc_told = s; if (r & 2) raise_event(E_RTC_CARRY);
    rtc_show(); bool same = true, any = false;
    static const uint8_t pairs[6][2] = { { 0x10, 2 }, { 0x12, 4 }, { 0x14, 6 }, { 0x16, 8 }, { 0x18, 10 }, { 0x1a, 12 } };
    for (int i = 0; i < 6; i++) if (IO8(RTC(pairs[i][0])) & 0x80) { any = true; if ((IO8(RTC(pairs[i][0])) & 0x7f) != (IO8(RTC(pairs[i][1])) & 0x7f)) same = false; }
    if (IO8(RTC(0x1e)) & 0x80) { any = true; if ((IO16(RTC(0x1c)) & 255) != (IO16(RTC(14)) & 255)) same = false; }
    if (any && same && r & 1) raise_event(E_RTC_ALARM);
  }
  rtc_plan();
}
static uint32_t rtc_read(uint32_t at, int size) { if ((at & 0xff) < 16) { int day = IO8(RTC(8)); if (rtc_on) { rtc_show(); IO8(RTC(8)) = (int)((rtc_now() / 86400 + 6) % 7); (void)day; } } return io_get(at, size); }
static void rtc_write(uint32_t at, uint32_t x, int size) {
  int off = at & 0xff; if (off < 16 && rtc_on) { rtc_show(); }
  io_put(at, x, size);
  if (off < 16) { if (off) rtc_take(); }
  else if (off == 0x24) { if (x & 2) IO8(at) &= ~2; bool on = x & 1; if (on != rtc_on) { if (on) { rtc_take(); rtc_told = rtc_seconds; } else { rtc_show(); rtc_seconds = rtc_now(); } rtc_on = on; } rtc_plan(); }
  else if (off == 0x22) rtc_plan();
}
