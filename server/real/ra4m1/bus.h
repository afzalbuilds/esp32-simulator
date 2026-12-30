// The memory of the registers, the events (ICU, ELC) and the two units that copy data without the processor (DTC, DMAC).
// A register that does nothing special here keeps what the program writes, so the program can read it back.
static uint8_t io[0x100000] __attribute__((aligned(8)));  // 0x40000000 to 0x400fffff. The control of the flash (0x407exxxx) uses the free end of it
#define IO8(at) io[(at) & 0xfffff]
#define IO16(at) (*(uint16_t*)(io + ((at) & 0xffffe)))
#define IO32(at) (*(uint32_t*)(io + ((at) & 0xffffc)))
static inline uint32_t io_get(uint32_t at, int size) { at &= 0xfffff; return size == 4 ? *(uint32_t UNALIGNED*)(io + at) : size == 2 ? *(uint16_t UNALIGNED*)(io + at) : io[at]; }
static inline void io_put(uint32_t at, uint32_t x, int size) { at &= 0xfffff; if (size == 4) *(uint32_t UNALIGNED*)(io + at) = x; else if (size == 2) *(uint16_t UNALIGNED*)(io + at) = x; else io[at] = x; }

#define TICKS 5                             // the time for the worker counts with 240 MHz
IMPORT(pin) extern void host_pin(double t, int pin, int out, int level, int pull);
IMPORT(before) extern void host_before(double t);
IMPORT(volts) extern int host_volts(double t, int pin);                  // -1: nothing is connected
IMPORT(spi) extern int host_spi(double t, int sck, int miso, int mosi, int byte);
IMPORT(find) extern int host_find(double t, int sda, int scl, int hertz, int address);
IMPORT(write) extern void host_write(double t, int sda, int scl, int hertz, int address, int count);          // the bytes are in letter[]
IMPORT(read) extern int host_read(double t, int sda, int scl, int hertz, int address, int count);             // the answer comes to letter[]
IMPORT(serial) extern void host_serial(double t, int unit, int baud, int byte);
IMPORT(analog) extern void host_analog(double t, int pin, int millivolts);                                    // -1: not any more
IMPORT(usb) extern void host_usb(double t, int byte);
IMPORT(due) extern void host_alarm(double t);                                                                   // the time for a change that the worker planned
IMPORT(watched) extern int host_watched(double t, uint32_t pc);                                               // 1: go back to the caller
IMPORT(unknown) extern void host_unknown(uint32_t at, uint32_t value, int size);                              // for the developers: a register that this file does not know
static uint8_t letter[4096];
static inline double now_t(void) { return (double)m.cycles * TICKS; }

// ---- events: a part of the chip says that something happened. The ICU makes an interrupt of it, when IELSR links them ----
enum { E_IRQ = 1, E_DMAC = 17, E_DTC_END = 22, E_FLASH = 24, E_AGT = 30, E_WDT = 37, E_RTC_ALARM = 38, E_RTC_PERIOD, E_RTC_CARRY, E_ADC = 41, E_USB_FIFO0 = 49, E_USB_FIFO1, E_USB, E_IIC = 53, E_GPT = 87, E_SCI = 152, E_SPI = 173 };
#define IELSR(n) IO32(0x40006300 + 4 * (n))
static uint32_t linked[256];                // for every event: the interrupts that want it, one bit each
static uint8_t dma_wants[256];              // the same for the four channels of the DMAC
static uint8_t adc_wants[256];              // and for the starts of the ADC through the ELC
static uint8_t gpt_wants[256];              // and for the eight signals A to H that the ELC gives to the GPT timers
static void adc_start(void);
static void gpt_signal(int signals);
static void icu_relink(void) {
  memset(linked, 0, sizeof linked); memset(dma_wants, 0, sizeof dma_wants); memset(adc_wants, 0, sizeof adc_wants); memset(gpt_wants, 0, sizeof gpt_wants);
  for (int i = 0; i < 32; i++) if (IELSR(i) & 0xff) linked[IELSR(i) & 0xff] |= 1u << i;
  for (int i = 0; i < 4; i++) if (IO32(0x40006280 + 4 * i) & 0xff) dma_wants[IO32(0x40006280 + 4 * i) & 0xff] |= 1 << i;
  if (IO8(0x40041000) & 0x80) for (int i = 8; i < 10; i++) if (IO16(0x40041010 + 4 * i) & 0xff) adc_wants[IO16(0x40041010 + 4 * i) & 0xff] = 1;
  if (IO8(0x40041000) & 0x80) for (int i = 0; i < 8; i++) if (IO16(0x40041010 + 4 * i) & 0xff) gpt_wants[IO16(0x40041010 + 4 * i) & 0xff] |= 1 << i;
}
static bool still_wanted(int line) { return line < 32 && IELSR(line) >> 16 & 1 && !(IELSR(line) >> 24 & 1); }
static bool dtc_run(int slot);
static void dma_run(int channel);
static bool raise_line(int slot) {          // false: nothing for the processor
  uint32_t* link = &IELSR(slot);
  if (*link >> 24 & 1 && IO8(0x4000540c) & 1) {     // the DTC takes it
    if (!dtc_run(slot)) return false;
    *link &= ~(1u << 24);
  }
  *link |= 1u << 16; pend(16 + slot);
  return true;
}
static void raise_event(int event) {
  for (uint32_t rest = linked[event]; rest; rest &= rest - 1) raise_line(__builtin_ctz(rest));
  for (int rest = dma_wants[event]; rest; rest &= rest - 1) dma_run(__builtin_ctz(rest));
  if (adc_wants[event]) adc_start();
  if (gpt_wants[event]) gpt_signal(gpt_wants[event]);
}

// ---- the parts of the chip can reach everything that the program can reach ----
static uint32_t bus_read(uint32_t at, int size) { return IN_RAM(at, size) ? (size == 4 ? *(uint32_t UNALIGNED*)(ram + at - 0x20000000u) : size == 2 ? *(uint16_t UNALIGNED*)(ram + at - 0x20000000u) : ram[at - 0x20000000u]) : IN_FLASH(at, size) ? (size == 4 ? *(uint32_t UNALIGNED*)(flash + at) : size == 2 ? *(uint16_t UNALIGNED*)(flash + at) : flash[at]) : io_read(at, size); }
static void bus_write(uint32_t at, uint32_t x, int size) {
  if (!IN_RAM(at, size)) { io_write(at, x, size); return; }
  uint32_t a = at - 0x20000000u; if (size == 4) *(uint32_t UNALIGNED*)(ram + a) = x; else if (size == 2) *(uint16_t UNALIGNED*)(ram + a) = x; else ram[a] = x;
  if (UNLIKELY(ram_pages[a >> 12] != 0)) forget_ram(a, size);
}
static inline uint32_t step_of(int mode, uint32_t at, int size) { return mode == 2 ? at + size : mode == 3 ? at - size : at; }

/** One start of the DTC. Its description is in the memory: 16 bytes for each interrupt. true: the processor gets the interrupt too. */
static bool dtc_run(int slot) {
  uint32_t info = bus_read(IO32(0x40005404) + 4 * slot, 4); bool tell = false;
  for (int links = 0; links < 64; links++, info += 16) {
    uint32_t set = bus_read(info, 4), from = bus_read(info + 4, 4), to = bus_read(info + 8, 4), count = bus_read(info + 12, 4);
    int mode = set >> 30, size = 1 << (set >> 28 & 3), from_step = set >> 26 & 3, to_step = set >> 18 & 3; bool from_is_area = !(set >> 20 & 1), over = false;
    uint32_t cra = count >> 16, crb = count & 0xffff;
    if (mode == 0) {                       // normal: one piece each time
      bus_write(to, bus_read(from, size), size); from = step_of(from_step, from, size); to = step_of(to_step, to, size);
      cra = (cra - 1) & 0xffff; over = !cra;
    } else if (mode == 1) {                // repeat: at the end it starts again
      uint32_t whole = cra >> 8, left = cra & 255;
      bus_write(to, bus_read(from, size), size); from = step_of(from_step, from, size); to = step_of(to_step, to, size);
      left = (left - 1) & 255; if (!left) { left = whole; uint32_t back = (whole ? whole : 256) * size; if (from_is_area) { if (from_step >= 2) from += from_step == 2 ? -back : back; } else if (to_step >= 2) to += to_step == 2 ? -back : back; }
      cra = whole << 8 | left;
    } else {                               // block: all pieces of a block at once
      uint32_t whole = cra >> 8, first_from = from, first_to = to;
      for (uint32_t i = whole ? whole : 256; i; i--) { bus_write(to, bus_read(from, size), size); from = step_of(from_step, from, size); to = step_of(to_step, to, size); }
      if (from_is_area) from = first_from; else to = first_to;
      crb = (crb - 1) & 0xffff; over = !crb;
    }
    bus_write(info + 4, from, 4); bus_write(info + 8, to, 4); bus_write(info + 12, cra << 16 | crb, 4);
    bool chain = set >> 23 & 1, chain_at_end = set >> 22 & 1;
    if (chain && (!chain_at_end || over || (mode == 1 && (cra & 255) == cra >> 8))) continue;
    tell = over || set >> 21 & 1;
    break;
  }
  return tell;
}

// ---- DMAC: four channels, each with a source, a destination and a number of pieces ----
#define DMA(n, off) (0x40005000 + 0x40 * (n) + (off))
static void dma_run(int n) {
  if (!(IO8(DMA(n, 0x1c)) & 1) || !(IO8(0x40005200) & 1)) return;
  uint32_t from = IO32(DMA(n, 0)), to = IO32(DMA(n, 4)), cra = IO32(DMA(n, 8)), tmd = IO16(DMA(n, 0x10)), amd = IO16(DMA(n, 0x14)); uint16_t crb = IO16(DMA(n, 0xc));
  int mode = tmd >> 14, area = tmd >> 12 & 3, size = 1 << (tmd >> 8 & 3), from_step = amd >> 14 & 3, to_step = amd >> 6 & 3, pieces = 1; bool over = false;
  uint32_t first_from = from, first_to = to;
  #define DMA_STEP(kind, at) (kind == 1 ? at + IO32(DMA(n, 0x18)) : step_of(kind, at, size))
  if (mode == 2) pieces = cra >> 16 ? cra >> 16 : 1024;
  while (pieces--) { bus_write(to, bus_read(from, size), size); from = DMA_STEP(from_step, from); to = DMA_STEP(to_step, to); }
  if (mode == 0) { if (cra & 0xffff) { cra = (cra & 0xffff0000) | (((cra & 0xffff) - 1) & 0xffff); over = !(cra & 0xffff); } }
  else if (mode == 1) { uint32_t whole = cra >> 16, left = (cra - 1) & 0x3ff; if (!left) { left = whole; uint32_t back = (whole ? whole : 1024) * size; if (area == 1) from -= from_step == 2 ? back : 0; else if (area == 0) to -= to_step == 2 ? back : 0; crb--; over = !crb; } cra = whole << 16 | left; }
  else { if (area == 1) from = first_from; else if (area == 0) to = first_to; crb--; over = !crb; }
  IO32(DMA(n, 0)) = from; IO32(DMA(n, 4)) = to; IO32(DMA(n, 8)) = cra; IO16(DMA(n, 0xc)) = crb;
  if (over) { IO8(DMA(n, 0x1c)) = 0; IO8(DMA(n, 0x1e)) |= 0x10; if (IO8(DMA(n, 0x13)) & 0x10) raise_event(E_DMAC + n); }
}

static void pins_changed_links(int event);
static void bus_write_reg(uint32_t at, uint32_t x, int size) {   // ICU, ELC, DTC, DMAC
  if (at >= 0x40006300 && at < 0x40006380) {
    int slot = (at - 0x40006300) >> 2; uint32_t old = IELSR(slot); io_put(at, x, size); uint32_t now = IELSR(slot);
    if (!(old >> 16 & 1)) IELSR(slot) = now &= ~(1u << 16);    // the program can only clear IR
    if ((old ^ now) & 0xff) icu_relink();
    if (old >> 16 & 1 && !(now >> 16 & 1)) { pending &= ~(1ull << (16 + slot)); if ((now & 0xff) >= E_IRQ && (now & 0xff) < E_IRQ + 16) pins_changed_links(now & 0xff); }
    return;
  }
  if (at >= 0x40005000 && at < 0x40005100 && (at & 0x3f) == 0x1d) { io_put(at, x, size); while (IO8(at) & 1) { dma_run(at >> 6 & 3); if (!(IO8(at) & 0x10) || !(IO8((at & ~0x3fu) + 0x1c) & 1)) IO8(at) &= ~1; } return; }
  if (at >= 0x40005000 && at < 0x40005100 && (at & 0x3f) == 0x1e) { IO8(at) &= x | 0x80; return; }
  io_put(at, x, size);
  if ((at >= 0x40006280 && at < 0x40006290) || (at >= 0x40041000 && at < 0x40041060)) icu_relink();
}
