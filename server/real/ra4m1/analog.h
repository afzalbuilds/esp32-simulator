// ADC (14 bits), DAC (12 bits, at A0) and the control of the flash with the 8 KB for EEPROM.

// ---- ADC ----
#define ADC(off) (0x4005c000 + (off))
static const uint8_t adc_pins[] = { 0x00, 0x01, 0x02, 0x03, 0x04, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 255, 255, 255, 255, 255, 0x50, 0x51, 0x52, 0x13, 0x12, 0x11, 0x10 };
static int supply = 5000;                   // millivolts at AVCC0
static uint32_t noise = 1;
static int reference(void) { int r = IO8(ADC(0x8a)) & 3; return r == 1 ? (host_volts(now_t(), -2) > 0 ? host_volts(now_t(), -2) : supply) : r >= 2 ? 1450 : supply; }   // 1: the pin AREF. 2: the reference inside of the chip
static uint32_t adc_value(int millivolts) {
  int bits = (IO16(ADC(0xe)) >> 1 & 3) == 3 ? 14 : 12; double top = 1 << bits, x = floor(millivolts * top / reference());
  x = x < 0 ? 0 : x > top - 1 ? top - 1 : x; return (uint32_t)x << (IO16(ADC(0xe)) >> 15 & 1 ? 16 - bits : 0);
}
static uint32_t adc_wanted(void) { return IO16(ADC(4)) | (uint32_t)IO16(ADC(6)) << 16; }
static void adc_plan(void) { int parts = __builtin_popcount(adc_wanted()) + (IO16(ADC(0x12)) >> 8 & 3 ? 1 : 0); set_alarm(A_ADC, m.cycles + 30 + (int64_t)(parts ? parts : 1) * (IO8(ADC(0xe0)) + 42)); }    // one value: the time for the sample, and for 14 bits
static void adc_start(void) { IO16(ADC(0)) |= 0x8000; adc_plan(); }
static void adc_fire(void) {
  set_alarm(A_ADC, NEVER); if (!(IO16(ADC(0)) & 0x8000)) return;
  uint32_t wanted = adc_wanted(), extra = IO16(ADC(0x12)); host_before(now_t());
  for (; wanted; wanted &= wanted - 1) {
    int n = __builtin_ctz(wanted), p = n < (int)sizeof adc_pins ? adc_pins[n] : 255, mv = p == 255 ? 0 : host_volts(now_t(), p);
    if (mv < 0) { noise ^= noise << 13; noise ^= noise >> 17; noise ^= noise << 5; mv = PFS(p) >> 4 & 1 ? supply - 20 : supply / 4 + noise % 900; }                 // nothing is connected: the value jumps
    IO16(ADC(0x20) + 2 * n) = adc_value(mv);
  }
  if (extra & 0x100) IO16(ADC(0x1a)) = adc_value(1050 + 90);                                        // the thermometer inside of the chip: about 25 degrees
  if (extra & 0x200) IO16(ADC(0x1c)) = adc_value(1450);                                             // the reference inside of the chip
  bool again = (IO16(ADC(0)) >> 13 & 3) == 2;
  if (again) adc_plan(); else IO16(ADC(0)) &= ~0x8000;
  if (IO16(ADC(0)) & 0x1000 || linked[E_ADC]) raise_event(E_ADC);
}
static void adc_write(uint32_t at, uint32_t x, int size) {
  uint32_t old = IO16(ADC(0)); io_put(at, x, size); if ((at & 0xfff) >= 2) return;
  if (IO16(ADC(0)) & 0x8000) { if (!(old & 0x8000)) adc_plan(); } else set_alarm(A_ADC, NEVER);
}

// ---- DAC ----
static int dac_told = -1;
static void dac_write(uint32_t at, uint32_t x, int size) {
  io_put(at, x, size); int code = IO16(0x4005e000); if (IO8(0x4005e005) & 0x80) code >>= 4;
  int mv = IO8(0x4005e004) & 0x40 ? (int)((code & 4095) * (int64_t)supply / 4096) : -1; if (mv != dac_told) host_analog(now_t(), 0x0e, dac_told = mv);
}

// ---- the flash: programs can change the 8 KB of data flash (0x40100000), and also their own flash ----
static uint8_t eeprom[0x2000] __attribute__((aligned(8))); static int64_t flash_ready; static bool eeprom_changed;
#define FLC(off) (0x407ec000 + (off))
static uint32_t flash_reads(uint32_t at, int size) {
  if ((at & 0xfffff) == 0xec12c) IO8(at) = m.cycles >= flash_ready && IO8(FLC(0x114)) & 0x80 ? 0x40 : 0;       // FRDY: the order is done, until the program takes the order back
  return io_get(at, size);
}
static void flash_order(int order) {
  uint32_t from = IO16(FLC(0x108)) | (uint32_t)IO16(FLC(0x110)) << 16, to = IO16(FLC(0x118)) | (uint32_t)IO16(FLC(0x120)) << 16; int what = order & 7; double us = 50;
  IO8(FLC(0x128)) = 0;
  if (from >= 0xfe000000u) {                 // the data flash. The program itself (another address) cannot be changed here
    from &= 0x1fff; to &= 0x1fff;
    if (what == 1) { eeprom[from] &= IO8(FLC(0x130)); us = 52; eeprom_changed = true; }
    else if (what == 4) { from &= ~0x3ffu; to |= 0x3ff; for (uint32_t i = from; i <= to; i++) eeprom[i] = 255; us = 9000; eeprom_changed = true; }
    else if (what == 3) { for (uint32_t i = from; i <= to; i++) if (eeprom[i] != 255) IO8(FLC(0x128)) = 8; us = 16; }
  }
  flash_ready = m.cycles + (int64_t)(us * 48); if (linked[E_FLASH]) set_alarm(A_DMA, flash_ready);
}
static void flash_fire(void) { set_alarm(A_DMA, NEVER); raise_event(E_FLASH); }
static void flash_writes(uint32_t at, uint32_t x, int size) {
  uint32_t off = at & 0xfffff;
  if (off == 0xeffb2) { IO16(at) = x >> 8 == 0xaa ? x & 0xff : IO16(at); return; }       // FENTRYR
  io_put(at, x, size);
  if (off == 0xec114 && x & 0x80) flash_order(x);
}
