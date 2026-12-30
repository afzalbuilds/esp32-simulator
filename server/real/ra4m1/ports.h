// The pins: PORT registers, the function of every pin (PFS), interrupts of pins (IRQ0 to IRQ15).
// A pin has the number port * 16 + bit here, for example 0x111 is P111. The worker knows the numbers of the boards.
#define PINS 160
#define PFS(p) IO32(0x40040800 + 4 * (p))   // PODR 0, PIDR 1, PDR 2, PCR 4 (pull-up), NCODR 6 (open drain), ISEL 14 (interrupt), ASEL 15 (analog), PMR 16 (a part of the chip has the pin), PSEL 24 to 28 (which part)
#define PORTS 10
static uint16_t in[PORTS], out_now[PORTS], level_now[PORTS], pull_now[PORTS], told[PORTS];   // in: levels from outside. out_now: this pin is an output, with level_now
static uint16_t analog_out;                 // P014 belongs to the DAC
enum { BY_AGT = 1, BY_GTETRG, BY_GPT, BY_SCI_EVEN, BY_SCI_ODD, BY_SPI, BY_IIC, BY_USB = 0x13 };

/** Which timer output is at a pin: channel * 2 + (0 for A, 1 for B). 255: none. From the table of pins in the Arduino package. */
static const uint8_t gpt_pins[][2] = {
  { 0x17, 0 }, { 0x1d, 4 }, { 0x16, 1 }, { 0x15, 2 }, { 0x14, 3 }, { 0x13, 4 }, { 0x12, 5 }, { 0x1b, 6 }, { 0x1c, 7 }, { 0x32, 8 }, { 0x31, 9 }, { 0x25, 8 }, { 0x24, 9 }, { 0x11, 10 }, { 0x10, 11 },
  { 0x49, 10 }, { 0x48, 11 }, { 0x4b, 12 }, { 0x40, 12 }, { 0x4a, 13 }, { 0x41, 13 }, { 0x34, 14 }, { 0x33, 15 }, { 0x19, 2 }, { 0x1a, 3 }, { 0x2c, 1 }, { 0x18, 1 }, { 0x2d, 0 }, { 0x30, 0 }, { 0x50, 4 }, { 0x51, 5 }, { 0x52, 7 } };
/** The same for the 16 interrupts of pins. */
static const uint8_t irq_pins[][2] = {
  { 0x40, 0 }, { 0x41, 5 }, { 0x42, 4 }, { 0x2d, 2 }, { 0x2c, 3 }, { 0x4b, 4 }, { 0x4a, 5 }, { 0x49, 6 }, { 0x48, 7 }, { 0x26, 0 }, { 0x25, 1 }, { 0x20, 0 }, { 0x34, 9 }, { 0x32, 5 }, { 0x31, 6 }, { 0x1a, 3 }, { 0x1b, 4 },
  { 0x15, 0 }, { 0x14, 1 }, { 0x11, 1 }, { 0x10, 2 }, { 0x51, 11 }, { 0x52, 12 }, { 0x0f, 7 }, { 0x0b, 15 }, { 0x04, 3 }, { 0x02, 2 }, { 0x01, 7 }, { 0x00, 6 } };
/** The pins of the serial buses. What a pin does there: */
enum { SCK, MISO, MOSI, SCL, SDA, RX, TX };
static const uint8_t bus_pins[][4] = {      // the part (PSEL), its number, the task, the pin
  { BY_SPI, 0, SCK, 0x12 }, { BY_SPI, 0, MISO, 0x10 }, { BY_SPI, 0, MISO, 0x4a }, { BY_SPI, 0, MOSI, 0x11 }, { BY_SPI, 0, MOSI, 0x4b },
  { BY_SPI, 1, SCK, 0x1b }, { BY_SPI, 1, SCK, 0x24 }, { BY_SPI, 1, MISO, 0x1a }, { BY_SPI, 1, MOSI, 0x19 },
  { BY_IIC, 0, SCL, 0x40 }, { BY_IIC, 0, SCL, 0x24 }, { BY_IIC, 0, SCL, 0x48 }, { BY_IIC, 0, SDA, 0x41 }, { BY_IIC, 0, SDA, 0x47 },
  { BY_IIC, 1, SCL, 0x10 }, { BY_IIC, 1, SCL, 0x25 }, { BY_IIC, 1, SDA, 0x11 }, { BY_IIC, 1, SDA, 0x26 },
  { BY_SCI_EVEN, 0, RX, 0x10 }, { BY_SCI_EVEN, 0, RX, 0x14 }, { BY_SCI_EVEN, 0, RX, 0x26 }, { BY_SCI_EVEN, 0, RX, 0x4a }, { BY_SCI_EVEN, 0, TX, 0x11 }, { BY_SCI_EVEN, 0, TX, 0x25 }, { BY_SCI_EVEN, 0, TX, 0x4b },
  { BY_SCI_EVEN, 0, SCK, 0x12 }, { BY_SCI_EVEN, 0, SCK, 0x24 }, { BY_SCI_EVEN, 0, SCK, 0x40 },
  { BY_SCI_ODD, 1, RX, 0x2c }, { BY_SCI_ODD, 1, RX, 0x42 }, { BY_SCI_ODD, 1, RX, 0x52 }, { BY_SCI_ODD, 1, TX, 0x2d }, { BY_SCI_ODD, 1, TX, 0x41 }, { BY_SCI_ODD, 1, TX, 0x51 },
  { BY_SCI_ODD, 1, SCK, 0x10 }, { BY_SCI_ODD, 1, SCK, 0x19 }, { BY_SCI_ODD, 1, SCK, 0x1c }, { BY_SCI_ODD, 1, SCK, 0x40 },
  { BY_SCI_EVEN, 2, RX, 0x31 }, { BY_SCI_EVEN, 2, TX, 0x12 }, { BY_SCI_EVEN, 2, TX, 0x1c }, { BY_SCI_EVEN, 2, TX, 0x32 }, { BY_SCI_EVEN, 2, SCK, 0x1b },
  { BY_SCI_ODD, 9, RX, 0x1a }, { BY_SCI_ODD, 9, RX, 0x48 }, { BY_SCI_ODD, 9, TX, 0x19 }, { BY_SCI_ODD, 9, TX, 0x49 }, { BY_SCI_ODD, 9, SCK, 0x1b }, { BY_SCI_ODD, 9, SCK, 0x24 } };
static uint8_t gpt_of[PINS], irq_of[PINS], pins_of_gpt[16][4], pins_of_irq[16][4];
static void pins_begin(void) {
  memset(gpt_of, 255, sizeof gpt_of); memset(irq_of, 255, sizeof irq_of); memset(pins_of_gpt, 255, sizeof pins_of_gpt); memset(pins_of_irq, 255, sizeof pins_of_irq);
  for (int i = 0; i < (int)(sizeof gpt_pins / 2); i++) { int p = gpt_pins[i][0], g = gpt_pins[i][1], k = 0; gpt_of[p] = g; while (k < 3 && pins_of_gpt[g][k] != 255) k++; pins_of_gpt[g][k] = p; }
  for (int i = 0; i < (int)(sizeof irq_pins / 2); i++) { int p = irq_pins[i][0], q = irq_pins[i][1], k = 0; irq_of[p] = q; while (k < 3 && pins_of_irq[q][k] != 255) k++; pins_of_irq[q][k] = p; }
}
static inline int function_of(int p) { uint32_t f = PFS(p); return f >> 16 & 1 ? f >> 24 & 31 : 0; }
/** The pin that has this task now, or -1. */
static int bus_pin(int by, int unit, int task) { for (int i = 0; i < (int)(sizeof bus_pins / 4); i++) if (bus_pins[i][0] == by && bus_pins[i][1] == unit && bus_pins[i][2] == task && function_of(bus_pins[i][3]) == by) return bus_pins[i][3]; return -1; }
static bool is_bus_output(int p, int by) { for (int i = 0; i < (int)(sizeof bus_pins / 4); i++) if (bus_pins[i][3] == p && bus_pins[i][0] == by) return bus_pins[i][2] == TX || bus_pins[i][2] == MOSI || bus_pins[i][2] == SCK; return false; }

// ---- the 96 lights of the Uno R4 WiFi: 11 pins, and a light between two of them in each direction ----
static const uint8_t matrix_pins[11] = { 0x03, 0x04, 0x0b, 0x0c, 0x0d, 0x0f, 0x24, 0x25, 0x26, 0x2c, 0x2d }, matrix_order[11] = { 7, 3, 4, 8, 0, 6, 5, 1, 2, 10, 9 };   // how the board connects them: the lights go through the pins in this order
static bool has_matrix; static uint8_t matrix_of[PINS], light_between[11][11]; static uint32_t matrix_high, matrix_low; static int64_t matrix_since; static double light_time[96];
EXPORT(matrix) double* matrix(int on) {     // the time that every light was on, in cycles
  if (on && !has_matrix) {
    has_matrix = true; memset(matrix_of, 255, sizeof matrix_of); memset(light_between, 255, sizeof light_between);
    for (int i = 0; i < 11; i++) matrix_of[matrix_pins[i]] = i;
    for (int k = 1, n = 0; k < 11; k++) for (int j = 0; j < k && n < 96; j++) { light_between[matrix_order[j]][matrix_order[k]] = n++; light_between[matrix_order[k]][matrix_order[j]] = n++; }
  }
  return light_time;
}
static void matrix_count(void) {
  for (uint32_t h = matrix_high; h; h &= h - 1) for (uint32_t l = matrix_low; l; l &= l - 1) { int n = light_between[__builtin_ctz(h)][__builtin_ctz(l)]; if (n < 96) light_time[n] += m.cycles - matrix_since; }
  matrix_since = m.cycles;
}
static void matrix_pin(int p, bool out, bool level) {
  if (!has_matrix || matrix_of[p] == 255) return;
  matrix_count(); uint32_t bit = 1u << matrix_of[p];
  matrix_high = out && level ? matrix_high | bit : matrix_high & ~bit; matrix_low = out && !level ? matrix_low | bit : matrix_low & ~bit;
}

static bool gpt_drives(int output); static bool gpt_level(int output);
static void gpt_input(int output, int level);
static inline int line_level(int p) { int port = p >> 4, b = p & 15; return (out_now[port] >> b & 1 ? level_now[port] : in[port]) >> b & 1; }
/** The level at a pin changed: an interrupt or a timer may listen. */
static void line_changed(int p, int level) {
  uint32_t f = PFS(p);
  if (f >> 14 & 1 && irq_of[p] != 255) { int q = irq_of[p], how = IO8(0x40006000 + q) & 3; if (how == 2 || (how == 1 && level) || ((how == 0 || how == 3) && !level)) raise_event(E_IRQ + q); }
  if (f >> 16 & 1 && (f >> 24 & 31) == BY_GPT && gpt_of[p] != 255) gpt_input(gpt_of[p], level);
}
/** The program cleared the mark of an interrupt that waits for LOW, and the pin is still LOW: here it is again. */
static void pins_changed_links(int event) {
  int q = event - E_IRQ; if ((IO8(0x40006000 + q) & 3) != 3) return;
  for (int k = 0; k < 4; k++) { int p = pins_of_irq[q][k]; if (p != 255 && PFS(p) >> 14 & 1 && !line_level(p)) { raise_event(event); return; } }
}
/** Looks what a pin does now, and tells it when it is new. */
static void pin_update(int p) {
  int port = p >> 4; uint32_t bit = 1u << (p & 15), f = PFS(p); bool out = f & 4, level = f & 1, pull = f >> 4 & 1;
  if (f >> 15 & 1) { out = false; pull = false; }
  else if (f >> 16 & 1) {
    int by = f >> 24 & 31;
    if (by == BY_GPT && gpt_of[p] != 255) { out = gpt_drives(gpt_of[p]); level = gpt_level(gpt_of[p]); }
    else if (by == BY_IIC) out = false;
    else { out = is_bus_output(p, by); level = by != BY_SPI; }
  }
  if (f >> 6 & 1 && level) out = false;                // open drain: only LOW is an output
  if (out) pull = false;
  uint32_t was_out = out_now[port] & bit, was_level = level_now[port] & bit, was_pull = pull_now[port] & bit;
  if (told[port] & bit && !was_out == !out && !was_pull == !pull && (!out || !was_level == !level)) return;
  int before = line_level(p);
  told[port] |= bit; out_now[port] = out ? out_now[port] | bit : out_now[port] & ~bit; level_now[port] = level ? level_now[port] | bit : level_now[port] & ~bit; pull_now[port] = pull ? pull_now[port] | bit : pull_now[port] & ~bit;
  matrix_pin(p, out, level);
  host_pin(now_t(), p, out, level, pull);
  int after = line_level(p); if (after != before) line_changed(p, after);
}
EXPORT(input) void input(int p, int level) {
  int port = p >> 4; uint16_t bit = 1 << (p & 15); if (p < 0 || p >= PINS || !(in[port] & bit) == !level) return;
  in[port] ^= bit; if (!(out_now[port] & bit)) line_changed(p, level);
}

static uint32_t port_inputs(int port) { host_before(now_t()); return (out_now[port] & level_now[port]) | (in[port] & ~out_now[port]); }
static uint32_t port_bits(int port, int which) { uint32_t x = 0; for (int b = 0; b < 16; b++) x |= (PFS(port * 16 + b) >> which & 1) << b; return x; }
static void port_set(int port, int which, uint32_t x) {           // which: 0 for the levels, 2 for the directions
  for (int b = 0; b < 16; b++) { uint32_t* f = &PFS(port * 16 + b); if ((*f >> which ^ x >> b) & 1) { *f ^= 1u << which; if (!(*f >> 16 & 1)) pin_update(port * 16 + b); } }
}
static void port_levels(int port, uint32_t bits, int level) { for (; bits; bits &= bits - 1) { int b = __builtin_ctz(bits); uint32_t* f = &PFS(port * 16 + b); if ((int)(*f & 1) != level) { *f ^= 1; if ((*f & 0x10004) == 4) pin_update(port * 16 + b); } } }
/** PORT0 to PORT9. In a word the first register is in the upper half. */
static uint32_t port_read(uint32_t at, int size) {
  int port = at >> 5 & 15; uint32_t w = 0; if (port >= PORTS) return 0;
  switch (at >> 2 & 7) { case 0: w = port_bits(port, 0) << 16 | port_bits(port, 2); break; case 1: w = port_inputs(port); }
  if (size == 4) return w;
  w = at & 2 ? w & 0xffff : w >> 16; return size == 2 ? w : at & 1 ? w & 255 : w >> 8;
}
static void port_write(uint32_t at, uint32_t x, int size) {
  int port = at >> 5 & 15; if (port >= PORTS || size == 1) return;
  uint32_t upper = size == 4 ? x >> 16 : x, lower = size == 4 ? x & 0xffff : x; bool first = size == 4 || !(at & 2), second = size == 4 || at & 2;
  switch (at >> 2 & 7) {
    case 0: if (first) port_set(port, 0, upper); if (second) port_set(port, 2, lower); break;
    case 2: if (first) port_levels(port, upper, 0); if (second) port_levels(port, lower, 1); break;
  }
}
static uint32_t pfs_read(uint32_t at, int size) {
  int p = (at - 0x40040800) >> 2; if (p >= PINS) return 0;
  uint32_t f = PFS(p) & ~2u; if (at % 4 + size > 3 || size == 4) { host_before(now_t()); f |= line_level(p) << 1; }
  if (size == 4) return f;
  return size == 2 ? (at & 2 ? f & 0xffff : f >> 16) : f >> 8 * (3 - (at & 3)) & 255;      // the lowest bits are at the highest address
}
static void pfs_write(uint32_t at, uint32_t x, int size) {
  int p = (at - 0x40040800) >> 2; if (p >= PINS || !(IO8(0x40040d03) & 0x40)) return;     // PWPR protects these registers
  uint32_t old = PFS(p), f = size == 4 ? x : size == 2 ? (at & 2 ? (old & 0xffff0000) | (x & 0xffff) : (old & 0xffff) | x << 16) : (old & ~(255u << 8 * (3 - (at & 3)))) | (x & 255) << 8 * (3 - (at & 3));
  PFS(p) = f & ~2u; if ((old ^ f) & ~2u) pin_update(p);
}
