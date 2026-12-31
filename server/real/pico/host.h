// The connection to the worker (server/real/pico.mjs). The chip calls the functions of the worker in the moment when something happens.
// They answer with news: a pin gets a level, now or later, or a voltage. The number they return says how many entries are in the inbox.
// "t" is the time in units of 1/240 microsecond since the power came on, as in the other chips of the simulator.
#ifdef __wasm__
#define IMPORT(name) __attribute__((import_module("env"), import_name(#name)))
#else
#define IMPORT(name)
#endif
/** The level of a pin, as somebody outside sees it. */
IMPORT(host_pin) int host_pin(double t, int pin, int level);
/** Which pins the chip drives, and which have a pull resistor: two words each. */
IMPORT(host_modes) int host_modes(double t, uint32_t out, uint32_t out_high, uint32_t up, uint32_t up_high, uint32_t down, uint32_t down_high);
/** The program reads a pin, and something has changed since the last time: the circuit has to answer first. */
IMPORT(host_sync) int host_sync(double t);
/** Everything else. The numbers are those of core.mjs, where both know them. */
IMPORT(host_event) int host_event(int kind, double t, uint32_t a, uint32_t b, uint32_t c, uint32_t d, const void* data, int length);
/** sin, cos ... of the computer, for the floating point functions in the ROM of the RP2040. */
IMPORT(host_math) double host_math(int what, double x, double y);

typedef struct { double t; uint32_t what, value; } News;
static News inbox[4096], plan[8192]; static int planned, plan_at; // plan: changes for later, in the order of their time
static uint8_t reply[4096], mail[65536];
static IAlarm plan_alarm;
#define NOW (clk->nanosCounter * 0.24)
#define VOLTS 100
#define BUTTON 99

static uint64_t outs, levels, ups, downs; // the pins as the worker knows them
static uint8_t driven[48];                // who drives a pin from outside: 0, 1, or 2: nobody
static bool dirty = true;                 // something has changed since the circuit answered last
static void news(int n);
static void flush_buses(void);
static void tell(int kind, uint32_t p, uint32_t q, uint32_t r, uint32_t s, const void* data, int length) { news(host_event(kind, NOW, p, q, r, s, data, length)); }
static void look_around(void) { if (dirty) { dirty = false; flush_buses(); news(host_sync(NOW)); } }

typedef struct { int number; IAlarm alarm; int step, value; uint32_t address; uint8_t out[1024]; int outs; uint8_t in[256]; int ins, at; int wanted; } Wire;
typedef struct { int number; IAlarm alarm; int value; bool mute; uint8_t out[2048]; int outs; } Bus;
enum { I_START, I_CONNECT, I_WRITE, I_READ, I_STOP };
static Wire wires[2] = { { 0 }, { 1 } }; static Bus buses[2] = { { 0 }, { 1 } };
static void uart_sent(int i, int v, int baud);
static void i2c_step(Wire* w, int step, uint32_t v);
static void spi_byte(Bus* s, uint32_t v, int bits, double ns);
static bool usb_open;
static bool reset_wanted;
static void watchdog_bites(void* ctx) { reset_wanted = true; leave = 1; }
#define FULL(fifo) ((fifo)->used >= (fifo)->capacity)

#define chip a
#define PINS 30
#define S(type) type##__RP2040
#define F(type, function) type##__RP2040_##function
#define N(name) name##_2040
#define PWM_CHANNEL PWMChannel__RP2040
#include "wires.h"
#undef chip
#undef PINS
#undef S
#undef F
#undef N
#undef PWM_CHANNEL
#define chip b
#define PINS 48
#define S(type) type
#define F(type, function) type##_##function
#define N(name) name##_2350
#define PWM_CHANNEL PWMChannel
#include "wires.h"
#undef chip
#undef PINS
#define ON(call) (kind ? call##_2350 : call##_2040)
#define PINS (kind ? 48 : 30)

// ---- pins ----
static inline uint64_t pin_bit(int n) { return 1ull << n; }
/** The level at a pin that the chip only reads: what is outside, or else its pull resistor. */
static void see(int n) {
  bool level = outs & pin_bit(n) ? !!(levels & pin_bit(n)) : driven[n] < 2 ? driven[n] : !!(ups & pin_bit(n));
  if (!(outs & pin_bit(n))) { if (!!(levels & pin_bit(n)) != level) { levels ^= pin_bit(n); news(host_pin(NOW, n, level)); } }
  world++; pio_quiet = 0;
  ON(input)(n, level);
}
static void apply(uint32_t what, uint32_t value) {
  if (pio_active() && pio_at < synced && !pio_busy) { if (kind) pio_run_2350(b, synced); else pio_run_2040(a, synced); } // the PIO blocks see the old level until now
  if (what < 48) { if ((int)what < PINS && driven[what] != value) { driven[what] = value; see(what); } }
  else if (what == BUTTON) ON(button)(value != 0);
  else if (what >= VOLTS && what < VOLTS + 48) { int first = 26, channel = what - VOLTS - first; if (channel >= 0 && channel < 4) ON(adc)(channel, value >= 3300 ? 4095 : (int)(value * 4096 / 3300)); }
}
static void plan_next(void) { if (plan_at < planned) IAlarm_schedule(plan_alarm, plan[plan_at].t / 0.24 - clk->nanosCounter); else planned = plan_at = 0; }
static void news(int n) {
  if (!n) return;
  // The functions of the worker can come back with news again, so this takes everything out of the inbox first.
  double now = NOW; bool later = false; int at_once = 0; uint32_t (*list)[2] = 0;
  for (int i = 0; i < n; i++) {
    News e = inbox[i];
    if (e.t <= now) { if (!list) list = malloc(n * sizeof *list); list[at_once][0] = e.what; list[at_once++][1] = e.value; continue; }
    if (planned == 8192 && plan_at) { memmove(plan, plan + plan_at, (planned - plan_at) * sizeof *plan); planned -= plan_at; plan_at = 0; }
    if (planned == 8192) continue;
    int at = planned++; while (at > plan_at && plan[at - 1].t > e.t) { plan[at] = plan[at - 1]; at--; }
    plan[at] = e; if (at == plan_at) later = true;
  }
  if (later) { plan_next(); leave = 1; }
  for (int i = 0; i < at_once; i++) apply(list[i][0], list[i][1]);
  if (list) free(list);
}
static void plan_fire(void* none) {
  double now = NOW + 1e-3;
  while (plan_at < planned && plan[plan_at].t <= now) { News e = plan[plan_at++]; apply(e.what, e.value); }
  plan_next();
}
static const AlarmCallbackVTable plan_calls = { .fire = plan_fire };

// ---- light strips ----
// A PIO block that sends bits to a WS2812 changes its pin 1.6 million times in a second. We put the bits together, and the worker gets the bytes of a
// whole message. For this, a rise of such a pin waits until we know how long it was HIGH.
typedef struct { bool held; double rise, last; int bits; uint8_t* bytes; } Strip;
static Strip strips[48]; static uint64_t strips_on;
static IAlarm strip_alarm; static bool strip_waits; // it looks again soon
#define STRIP_BYTES 24000
static void strip_end(int n) {
  Strip* s = &strips[n]; int bits = s->bits; s->bits = 0; strips_on &= ~pin_bit(n);
  if (bits >= 8) tell(3, n, 0, 0, 0, s->bytes, bits / 8);
}
/** Returns true when this change is a part of a message, or when we do not know it yet. */
static bool strip(int n, bool level) {
  Strip* s = &strips[n]; double t = NOW;
  if (level) {
    if (s->bits && t - s->last > 240 * 45) strip_end(n);
    s->held = true; s->rise = t; strips_on |= pin_bit(n);
    if (!strip_waits) { strip_waits = true; IAlarm_schedule(strip_alarm, 2100); leave = 1; }
    return true;
  }
  if (!s->held) return false;
  s->held = false;
  double high = (t - s->rise) / 240, turn = (s->rise - s->last) / 240;
  if (high < 0.15 || high > 1.15 || (s->bits && (turn < 0.8 || turn > 4))) { if (s->bits) strip_end(n); news(host_pin(s->rise, n, 1)); return false; }
  if (!s->bytes) s->bytes = malloc(STRIP_BYTES);
  if (s->bits < STRIP_BYTES * 8) { uint8_t* to = &s->bytes[s->bits >> 3]; *to = *to << 1 | (high > 0.55); s->bits++; }
  s->last = s->rise; return true;
}
static bool strips_look(void) {
  bool held = false;
  for (uint64_t left = strips_on; left; left &= left - 1) {
    int n = __builtin_ctzll(left); Strip* s = &strips[n];
    if (s->held && NOW - s->rise < 240 * 2) held = true;
    else if (s->held) { s->held = false; if (s->bits) strip_end(n); news(host_pin(s->rise, n, 1)); }
    if (s->bits && NOW - s->last > 240 * 45) strip_end(n);
    if (!s->held && !s->bits) strips_on &= ~pin_bit(n);
  }
  return held;
}
static void strip_fire(void* none) { bool held = strips_look(); if ((strip_waits = strips_on)) IAlarm_schedule(strip_alarm, held ? 2100 : 46000); }
static const AlarmCallbackVTable strip_calls = { .fire = strip_fire };

// ---- pins that the chip changes ----
static uint64_t exact, pwms; // exact: the worker wants every change, also of PWM
static float pwm_hz[48]; static uint32_t pwm_share[48];
static void pwm_look(void) {
  for (uint64_t left = pwms; left; left &= left - 1) {
    int n = __builtin_ctzll(left); uint32_t share = 0; float hz = ON(use)(n) == 4 && outs & pin_bit(n) ? ON(pwm_of)(n, &share) : 0;
    if (hz != pwm_hz[n] || share != pwm_share[n]) { pwm_hz[n] = hz; pwm_share[n] = share; union { float f; uint32_t u; } v = { hz }; tell(1, n, share, v.u, 0, 0, 0); }
    if (hz == 0) pwms &= ~pin_bit(n);
  }
}
static void modes(void) { news(host_modes(NOW, (uint32_t)outs, (uint32_t)(outs >> 32), (uint32_t)ups, (uint32_t)(ups >> 32), (uint32_t)downs, (uint32_t)(downs >> 32))); }
static void chip_pin(int32_t n, int32_t state, void* which) {
  if (!ON(is_pin)(n, which)) return;
  if (!pio_busy) flush_buses();
  uint64_t bit = pin_bit(n); uint32_t pads = ON(pads)(n); int use = ON(use)(n);
  bool out = state <= GPIOPinState_High, level = state == GPIOPinState_High, was = !!(outs & bit), change = false;
  if (!!(ups & bit) != (pads >> 3 & 1)) { ups ^= bit; change = true; }
  if (!!(downs & bit) != (pads >> 2 & 1)) { downs ^= bit; change = true; }
  dirty = true;
  if (out && !!(levels & bit) != level) {
    levels ^= bit; ON(input)(n, level);
    bool quiet = false;
    if (use == 4) { pwms |= bit; quiet = !(exact & bit); } else if (use >= 6 && use <= 8) quiet = strip(n, level);
    if (!quiet) news(host_pin(NOW, n, level));
  } else if (out && use == 4) pwms |= bit;
  if (out != was) { outs ^= bit; change = true; }
  if (change) modes();
  if (!out) see(n); else { world++; pio_quiet = 0; }
  leave = 1;
}

// ---- where a bus is ----
/** The pins that have this function now: a list of masks for the lines 0 ... 3 of a peripheral. 255: no pin. */
static uint32_t route(int use, int number, int step, int lines) {
  uint32_t found = 0xffffffff;
  for (int n = PINS - 1; n >= 0; n--) if (ON(use)(n) == use) {
    int line = n % lines, who = use == 2 ? (n + 4) / 8 % 2 : use == 1 ? n / 8 % 2 : n / 2 % 2;
    if (who == number) found = (found & ~(255u << 8 * line)) | (uint32_t)n << 8 * line;
  }
  return found;
}

// ---- serial ports ----
typedef struct { uint8_t out[512]; int outs, baud, known; double free; uint8_t in[8192]; int put, get; IAlarm alarm; bool feeding; uint32_t lines; } Port;
static Port ports[2];
static void port_flush(int i) {
  Port* p = &ports[i]; if (!p->outs && p->baud == p->known) return;
  uint32_t r = route(2, i, 4, 4); int n = p->outs; p->outs = 0; p->known = p->baud;
  tell(4, i, p->baud, r >> 8 & 255, r & 255, p->out, n);
}
static void uart_sent(int i, int v, int baud) {
  Port* p = &ports[i]; if (baud != p->baud) { port_flush(i); p->baud = baud; }
  double now = clk->nanosCounter, one = 1e10 / (baud < 1 ? 1 : baud);
  p->free = (p->free > now ? p->free : now) + one;
  p->out[p->outs++] = v; if (p->outs == 512) port_flush(i);
}
/** The bytes leave with the speed of the port. These flags say how many still wait: TXFE, TXFF and BUSY. */
static int32_t chip_uart(int i, int32_t flags) {
  Port* p = &ports[i]; double left = p->free - clk->nanosCounter; flags &= ~0xa8;
  if (left <= 0) return flags | 0x80;
  double bytes = left * p->baud / 1e10; return flags | 8 | (bytes > 32 ? 0x20 : 0) | (bytes <= 1 ? 0x80 : 0);
}
static void port_fire(void* ctx) {
  int i = (int)(intptr_t)ctx; Port* p = &ports[i]; p->feeding = false;
  if (p->put == p->get) return;
  ON(uart_feed)(i, p->in[p->get]); p->get = (p->get + 1) % sizeof p->in;
  if (p->put != p->get) { int baud = ON(uart_speed)(i); p->feeding = true; IAlarm_schedule(p->alarm, 1e10 / (baud < 300 ? 300 : baud)); }
}
static const AlarmCallbackVTable port_calls = { .fire = port_fire };

// ---- I2C ----
// The worker hears one whole message, not single bytes. An address is asked at once: is somebody there?
static uint32_t i2c_route(Wire* w) { uint32_t r = route(3, w->number, 2, 2); return (r & 0xffff); }
static void i2c_flush(Wire* w) { if (!w->outs) return; int n = w->outs; w->outs = 0; dirty = true; host_event(6, NOW, i2c_route(w), w->address, 0, 1, w->out, n); }
static int i2c_ask(Wire* w, int count) { int r = host_event(6, NOW, i2c_route(w), w->address, count, 0, 0, 0); w->ins = r >> 8; w->at = 0; memcpy(w->in, reply, w->ins > 256 ? 256 : w->ins); return r & 255; }
static void i2c_step(Wire* w, int step, uint32_t v) {
  double bits = 9; w->step = step; w->value = 1;
  if (step == I_START) { i2c_flush(w); bits = 1; }
  else if (step == I_CONNECT) {
    w->address = v & 0x3ff; bool read = v >> 16; int count = !read ? 0 : w->wanted > 0 && w->wanted <= 256 ? w->wanted : 1; w->wanted = 0; flush_buses();
    w->value = i2c_ask(w, count) == 0;
  } else if (step == I_WRITE) { if (w->outs < (int)sizeof w->out) w->out[w->outs++] = v; }
  else if (step == I_READ) { if (w->at >= w->ins) i2c_ask(w, 1); w->value = w->at < w->ins ? w->in[w->at++] : 255; }
  else { i2c_flush(w); bits = 1; }
  IAlarm_schedule(w->alarm, bits * ON(i2c_bit)(w->number)); leave = 1;
}
static void i2c_fire(void* ctx) { Wire* w = ctx; ON(i2c_done)(w->number, w->step, w->value); }
static const AlarmCallbackVTable i2c_calls = { .fire = i2c_fire };

// ---- SPI ----
/** When no part answers, the bytes wait here until a pin changes. So a picture for a display is not a hundred thousand messages. */
static int spi_ask(Bus* s, int count) {
  uint32_t r = route(1, s->number, 4, 4), low = (uint32_t)(outs & ~levels), high = (uint32_t)((outs & ~levels) >> 32); // the lines of a port: 0 in, 1 CS, 2 clock, 3 out
  int n = s->outs; s->outs = 0; dirty = true;
  return host_event(5, NOW, (r >> 16 & 255) | (r & 255) << 8 | (r >> 24) << 16, count, low, high, s->out, n);
}
static void flush_buses(void) { for (int i = 0; i < 2; i++) { if (buses[i].outs) spi_ask(&buses[i], 0); buses[i].mute = false; } }
static void spi_byte(Bus* s, uint32_t v, int bits, double ns) {
  int bytes = bits > 8 ? 2 : 1; uint32_t in = route(1, s->number, 4, 4) & 255;
  s->value = in < 48 && levels >> in & 1 ? (1u << bits) - 1 : 0; // when nobody answers, the line stays as it is: LOW on this chip, because its pins start with a pull-down
  if (s->outs + 2 > (int)sizeof s->out) spi_ask(s, 0);
  if (bytes == 2) s->out[s->outs++] = v >> 8;
  s->out[s->outs++] = v;
  if (!s->mute) { int n = spi_ask(s, bytes); if (n) s->value = bytes == 2 ? reply[0] << 8 | reply[1] : reply[0]; else s->mute = true; }
  IAlarm_schedule(s->alarm, ns); leave = 1;
}
static void spi_fire(void* ctx) { Bus* s = ctx; ON(spi_done)(s->number, s->value); }
static const AlarmCallbackVTable spi_calls = { .fire = spi_fire };

// ---- text for the USB port ----
static uint8_t typed[8192]; static int typed_put, typed_get;
static void type_on(void) { while (typed_get != typed_put && ON(usb_type)(typed[typed_get])) typed_get = (typed_get + 1) % sizeof typed; }

// ---- functions that somebody watches ----
#define WATCHES 64
static uint32_t watched[WATCHES]; static int watch_what[WATCHES], watch_count;
static uint32_t watch_bits[8]; // a quick "no" for most places in the program
static bool is_watched(uint32_t pc) {
  if (!(watch_bits[pc >> 6 & 7] >> (pc >> 1 & 31) & 1)) return false;
  for (int i = 0; i < watch_count; i++) if (watched[i] == pc) return true;
  return false;
}
/** 1: a function of the Pico SDK that reads from I2C. Its fourth value is the number of bytes, and the chip cannot know it in another way.
 *  2: _probe(address, sda, scl, hertz) of the library Wire. It switches the pins one by one to ask if somebody is at an address. We ask the worker, and jump over the function.
 *  3: write(this, bytes, length) of Serial: text that comes before the USB port is open gets lost, as on the real board.
 *  4: cyw43_arch_gpio_put(pin, level) of a Pico W: its light hangs on the wireless chip.
 *  32 and more: a function of the driver of that chip. The worker does its work (wifi.mjs). It reads and writes the registers and the memory itself, and says where the program goes on.
 *  Returns the address where the program goes on, or 0. */
static uint32_t saw(int core, uint32_t pc, uint32_t* r) {
  for (int i = 0; i < watch_count; i++) if (watched[i] == pc && watch_what[i] == 2) {
    flush_buses(); news(0); r[0] = (host_event(6, NOW, (r[1] & 255) | (r[2] & 255) << 8, r[0] & 127, 0, 0, 0, 0) & 255) == 0;
    *(kind ? &((CortexM33Core*)cores[core])->cycles : &((CortexM0Core*)cores[core])->cycles) += (int64_t)(11e9 / (r[3] ? r[3] : 100000) / cycle_ns);
    return r[14];
  } else if (watched[i] == pc && watch_what[i] == 4) { host_event(21, NOW, r[0], r[1] & 1, 0, 0, 0, 0); return r[14];
  } else if (watched[i] == pc && watch_what[i] >= 32) { flush_buses(); uint32_t to = host_event(22, NOW, watch_what[i], core, 0, 0, r, 64); tell(23, 0, 0, 0, 0, 0, 0); return to;
  } else if (watched[i] == pc && watch_what[i] == 1) {
    uint32_t base = *(uint32_t*)((r[0] >> 24 == 0x20 ? ram + (r[0] & 0xffffff) : flash + (r[0] & 0xffffff))); // struct i2c_inst: its registers come first
    wires[(base >> 14 & 3) == 2].wanted = r[3]; // I2C1 is at 0x40048000 or 0x40098000
  } else if (watched[i] == pc && watch_what[i] == 3 && !usb_open && r[2]) host_event(20, NOW, 0, 0, 0, 0, 0, 0);
  return 0;
}

static void connect_all(void) {
  static bool ready; if (ready) return; ready = true;
  memset(driven, 2, sizeof driven);
  #define ALARM(calls, ctx) SimulationClock_createAlarm(clk, (AlarmCallback){ .obj = (void*)(ctx), .vtable = &calls })
  plan_alarm = ALARM(plan_calls, 0); strip_alarm = ALARM(strip_calls, 0);
  for (int i = 0; i < 2; i++) { wires[i].alarm = ALARM(i2c_calls, &wires[i]); buses[i].alarm = ALARM(spi_calls, &buses[i]); ports[i].alarm = ALARM(port_calls, (intptr_t)i); }
  if (kind) connect_2350(); else connect_2040();
}
/** After a slice of time: everything that did not have to be told at once. */
/** The RP2350 has its real boot ROM. When it stays in there, it waits for a new program over USB: the sketch asked for that, or the flash is empty. */
static int in_rom;
static void rom_look(void) {
  if (!kind || program_at(0) >= 0x8000) { in_rom = 0; return; }
  if (++in_rom == 100) host_event(18, NOW, *(uint32_t*)flash == 0xffffffff, 0, 0, 0, 0, 0);
}
static void end_of_slice(void) { rom_look(); flush_buses(); for (int i = 0; i < 2; i++) port_flush(i); pwm_look(); type_on(); }
