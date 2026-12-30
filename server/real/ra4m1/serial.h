// The serial parts: SCI0, 1, 2 and 9 (serial ports, and SPI or I2C when the program wants that), IIC0 and IIC1, SPI0 and SPI1.
// A byte reaches the worker when its last bit leaves the pin. The answers of the parts at a bus come at the same time.

/** Bytes that wait for a serial port, from outside. */
typedef struct { uint8_t bytes[8192]; uint32_t in, out; } Queue;
static inline uint32_t queued(Queue* q) { return q->in - q->out; }

// ---- SCI ----
typedef struct {
  uint32_t at; int unit, events, by;        // its address, its number, its first event, the function of its pins
  bool full, busy, end; uint8_t shift, wait;                          // wait: the byte in TDR. shift: the byte that goes out
  uint8_t out[16], in[16]; int out_count, in_count; int64_t since; bool more_told;    // the 16 bytes of SCI0 and SCI1. since: the last byte came in
  Queue queue;
  uint8_t address; int state, wanted, got, sent;                      // as an I2C master. state: 0 nothing, 1 the address comes, 2 it writes, 3 it reads, 4 nobody answers
} Sci;
static Sci sci[4] = { { 0x40070000, 0, E_SCI, BY_SCI_EVEN }, { 0x40070020, 1, 158, BY_SCI_ODD }, { 0x40070040, 2, 163, BY_SCI_EVEN }, { 0x40070120, 9, 168, BY_SCI_ODD } };
enum { SMR, BRR, SCR, TDR, SSR, RDR, SCMR, SEMR, SNFR, SIMR1, SIMR2, SIMR3, SISR, SPMR, FTDR, FRDR = 16, MDDR = 18, SFCR = 20, SFDR = 22, SPTR = 28 };
#define S(r) IO8(s->at + (r))
#define S16(r) IO16(s->at + (r))
static int read_wanted;                     // the program is in a function that reads so many bytes from an I2C chip. The worker looks there. See watched_call
static bool fifo_on(Sci* s) { return s->unit < 2 && S16(SFCR) & 1; }
static double sci_bit(Sci* s) {             // cycles for one bit
  int semr = S(SEMR), n = S(SMR) & 3; double k = semr & 8 ? 12 : semr & 0x50 ? (semr & 0x50) == 0x50 ? 16 : 32 : 64;
  if (S(SMR) & 0x80 || S(SIMR1) & 1) k = S(SIMR1) & 1 && !(S(SMR) & 0x80) ? 64 : 8;
  double t = k / 2 * (1 << 2 * n) * (S(BRR) + 1); return semr & 4 && S(MDDR) ? t * 256 / S(MDDR) : t;
}
static double sci_byte(Sci* s) { int smr = S(SMR); return smr & 0x80 ? 8 * sci_bit(s) : (9 + (smr & 0x40 ? 0 : 1) + (smr & 0x20 ? 1 : 0) + (smr & 8 ? 1 : 0)) * sci_bit(s); }
static int sci_baud(Sci* s) { return (int)(HERTZ / sci_bit(s) + 0.5); }
static void sci_event(Sci* s, int which, int enable) { if (S(SCR) & enable) raise_event(s->events + which); }   // 0 RXI, 1 TXI, 2 TEI, 3 ERI
static void sci_shift(Sci* s) {             // takes the next byte, when there is one
  if (fifo_on(s)) {
    if (!s->out_count) return;
    s->shift = s->out[0]; memmove(s->out, s->out + 1, 15); s->out_count--; s->busy = true;
    if (s->out_count == (S16(SFCR) >> 4 & 15)) { S(SSR) |= 0x80; sci_event(s, 1, 0x80); }
  } else { if (!s->full) return; s->shift = s->wait; s->full = false; s->busy = true; S(SSR) |= 0x80; sci_event(s, 1, 0x80); }
  S(SSR) &= ~4; set_alarm(A_SCI + (s - sci), m.cycles + (int64_t)sci_byte(s));
}
static uint8_t turned(uint8_t x) { x = x >> 4 | x << 4; x = (x & 0xcc) >> 2 | (x & 0x33) << 2; return (x & 0xaa) >> 1 | (x & 0x55) << 1; }
static void sci_came(Sci* s, uint8_t byte) {
  if (!(S(SCR) & 0x10)) return;             // it does not listen
  if (fifo_on(s)) {
    if (s->in_count == 16) { S(SSR) |= 0x20; sci_event(s, 3, 0x40); return; }
    s->in[s->in_count++] = byte; s->since = m.cycles; s->more_told = false;
    int enough = S16(SFCR) >> 8 & 15; if (s->in_count >= (enough ? enough : 1)) { S(SSR) |= 0x40; if (s->in_count == (enough ? enough : 1)) sci_event(s, 0, 0x40); }
  } else {
    if (S(SSR) & 0x40) { S(SSR) |= 0x20; sci_event(s, 3, 0x40); return; }                       // the byte before was not read: this one is lost
    S(RDR) = byte; S(SSR) |= 0x40; sci_event(s, 0, 0x40);
  }
}
static void sci_fire(int i) {               // the last bit is out
  Sci* s = sci + i; s->busy = false; set_alarm(A_SCI + i, NEVER);
  if (S(SMR) & 0x80) {                      // with a clock: SPI
    bool low_first = !(S(SCMR) & 8); int sck = bus_pin(s->by, s->unit, SCK), miso = bus_pin(s->by, s->unit, RX), mosi = bus_pin(s->by, s->unit, TX);
    int back = host_spi(now_t(), sck, miso, mosi, low_first ? turned(s->shift) : s->shift); sci_came(s, low_first ? turned(back) : back);
  } else if (bus_pin(s->by, s->unit, TX) >= 0) host_serial(now_t(), s->unit, sci_baud(s), s->shift);
  sci_shift(s);
  if (!s->busy) { S(SSR) |= 4; sci_event(s, 2, 4); }
}
static void sci_listen(int i) {             // the next byte from outside, or the pause after the last one
  Sci* s = sci + i; bool on = S(SCR) & 0x10 && !(S(SMR) & 0x80);
  if (on && queued(&s->queue)) { sci_came(s, s->queue.bytes[s->queue.out++ & 8191]); set_alarm(A_SCI_IN + i, m.cycles + (int64_t)(queued(&s->queue) ? sci_byte(s) : 15 * sci_bit(s))); return; }
  set_alarm(A_SCI_IN + i, NEVER);
  if (on && fifo_on(s) && s->in_count && !s->more_told) { s->more_told = true; S(SSR) |= 1; sci_event(s, 0, 0x40); }   // some bytes, but not enough for the interrupt: after 15 bits of silence it comes anyway
}
EXPORT(hear) int hear(int unit, int byte) { // 0: no space
  for (int i = 0; i < 4; i++) if (sci[i].unit == unit) {
    Queue* q = &sci[i].queue; if (queued(q) >= sizeof q->bytes) return 0;
    q->bytes[q->in++ & 8191] = byte; if (queued(q) == 1 && (alarms[A_SCI_IN + i] == NEVER || alarms[A_SCI_IN + i] < m.cycles)) set_alarm(A_SCI_IN + i, m.cycles + (int64_t)(io[0x70001] ? sci_byte(sci + i) : 1000));
    return 1;
  }
  return 0;
}
// The same part as an I2C master ("simple I2C"): START, STOP and every byte are one step
static void sci_i2c_send(Sci* s, uint8_t byte);
static Sci* sci_at(uint32_t at) { int off = at & 0x1ff; return off < 0x60 ? sci + (off >> 5) : off >= 0x120 && off < 0x140 ? sci + 3 : 0; }
static uint32_t sci_read(uint32_t at, int size) {
  Sci* s = sci_at(at); if (!s) return 0;
  switch (at - s->at) {
    case RDR: S(SSR) &= ~0x40; return S(RDR);
    case FRDR: case FRDR + 1: {
      uint32_t x = s->in[0]; if ((at & 1 || size == 2) && s->in_count) { memmove(s->in, s->in + 1, 15); if (!--s->in_count) S(SSR) &= ~0x41; }
      if (queued(&s->queue) && alarms[A_SCI_IN + (s - sci)] == NEVER) set_alarm(A_SCI_IN + (s - sci), m.cycles + 100);
      return x;
    }
    case SFDR: case SFDR + 1: { uint32_t x = s->in_count | s->out_count << 8; return size == 2 ? x : at & 1 ? x >> 8 : x & 255; }
    case SPTR: return IO8(at) | 1;
    default: return io_get(at, size);
  }
}
static void sci_write(uint32_t at, uint32_t x, int size) {
  Sci* s = sci_at(at); if (!s) return;
  switch (at - s->at) {
    case TDR: S(TDR) = x; if (S(SIMR1) & 1) { sci_i2c_send(s, x); return; } s->wait = x; s->full = true; S(SSR) &= ~0x84; if (!s->busy) sci_shift(s); return;
    case FTDR: case FTDR + 1: if (!(at & 1) && size == 1) return; if (!fifo_on(s)) { s->wait = x; s->full = true; S(SSR) &= ~0x84; if (!s->busy) sci_shift(s); return; } if (s->out_count < 16) s->out[s->out_count++] = x; S(SSR) &= ~4; if (!s->busy) sci_shift(s); return;
    case SSR: S(SSR) = (S(SSR) & (x | (fifo_on(s) ? 0x04 : 0x84))) | (fifo_on(s) && s->out_count <= (S16(SFCR) >> 4 & 15) ? 0x80 : 0); if (fifo_on(s) && s->in_count) S(SSR) |= 0x40; return;
    case SCR: {
      uint32_t old = S(SCR); S(SCR) = x;
      if (x & 0x20 && !(old & 0x20)) { S(SSR) |= 0x84; if (x & 0x80 && !(S(SIMR1) & 1)) raise_event(s->events + 1); }
      else if (x & ~old & 0x80 && fifo_on(s) && s->out_count <= (S16(SFCR) >> 4 & 15)) { S(SSR) |= 0x80; raise_event(s->events + 1); }
      if (x & ~old & 4 && S(SSR) & 4) raise_event(s->events + 2);
      if (!(x & 0x20)) { s->full = s->busy = false; s->out_count = 0; S(SSR) |= 0x84; set_alarm(A_SCI + (s - sci), NEVER); }
      if (x & ~old & 0x10 && queued(&s->queue)) set_alarm(A_SCI_IN + (s - sci), m.cycles + (int64_t)sci_byte(s));
      return;
    }
    case SFCR: io_put(at, x, size); if (x & 2) s->in_count = 0; if (x & 4) s->out_count = 0; S16(SFCR) &= ~6; return;
    case SIMR3: {
      int old = S(SIMR3); S(SIMR3) = x & ~7; if (!(S(SIMR1) & 1)) return; (void)old;
      if (x & 3) { if (s->state == 2 && (x & 2)) host_write(now_t(), bus_pin(s->by, s->unit, TX), bus_pin(s->by, s->unit, RX), sci_baud(s), s->address, s->sent); s->state = 1; s->sent = 0; }      // START, or START again
      if (x & 4) { if (s->state == 2) host_write(now_t(), bus_pin(s->by, s->unit, TX), bus_pin(s->by, s->unit, RX), sci_baud(s), s->address, s->sent); s->state = 0; }
      if (x & 7) { S(SIMR3) |= 8 | (x & 0xf0); m.cycles += 0; raise_event(s->events + 2); }                                                                        // it is done
      return;
    }
    default: io_put(at, x, size);
  }
}
static void sci_i2c_send(Sci* s, uint8_t byte) {
  int sda = bus_pin(s->by, s->unit, TX), scl = bus_pin(s->by, s->unit, RX), hertz = sci_baud(s); bool yes = true;
  if (s->state == 1) { s->address = byte >> 1; yes = sda >= 0 && scl >= 0 && host_find(now_t(), sda, scl, hertz, s->address); s->state = !yes ? 4 : byte & 1 ? 3 : 2; s->got = 0; s->wanted = 0; s->sent = 0; }
  else if (s->state == 2) { if (s->sent < (int)sizeof letter) letter[s->sent++] = byte; }
  else if (s->state == 3) {
    if (s->got >= s->wanted) { s->wanted = read_wanted > 0 && read_wanted <= 256 ? read_wanted : 1; read_wanted = 0; s->got = 0; memset(letter, 255, s->wanted); host_read(now_t(), sda, scl, hertz, s->address, s->wanted); }
    S(RDR) = letter[s->got++]; S(SSR) |= 0x40; if (S(SCR) & 0x40) raise_event(s->events);
  } else yes = false;
  S(SISR) = yes ? 0 : 1; S(SSR) |= 0x84; if (S(SCR) & 0x80) raise_event(s->events + 1);
}

// ---- IIC: the I2C buses ----
typedef struct { int state, address, sent, wanted, got; bool stop, held, full; uint8_t byte, wait, data[4096]; } Iic;   // state: as above. held: byte goes out now. full: wait is the next one
static Iic iic[2];
#define I(n, r) IO8(0x40053000 + 0x100 * (n) + (r))
enum { ICCR1, ICCR2, ICMR1, ICMR2, ICMR3, ICFER, ICSER, ICIER, ICSR1, ICSR2, ICBRL = 16, ICBRH, ICDRT, ICDRR };
static double iic_bit(int n) { return ((I(n, ICBRL) & 31) + (I(n, ICBRH) & 31) + 2 + 4) * (double)(1 << (I(n, ICMR1) >> 4 & 7) << bus_shift); }   // the 4 is about the time that the edges need
static void iic_event(int n, int which, int enable) { if (I(n, ICIER) & enable) raise_event((n ? 58 : E_IIC) + which); }                              // 0 RXI, 1 TXI, 2 TEI, 3 ERI
static int iic_sda(int n) { return bus_pin(BY_IIC, n, SDA); } static int iic_scl(int n) { return bus_pin(BY_IIC, n, SCL); }
static int iic_hertz(int n) { return (int)(HERTZ / iic_bit(n)); }
enum { DO_START = 1, DO_BYTE, DO_STOP, DO_READ }; static int iic_does[2];
static void iic_do(int n, int what, double bits) { iic_does[n] = what; set_alarm(A_IIC + n, m.cycles + (int64_t)(bits * iic_bit(n))); }
static void iic_leave(int n) { Iic* b = iic + n; if (b->state == 2 && b->sent) { memcpy(letter, b->data, b->sent); host_write(now_t(), iic_sda(n), iic_scl(n), iic_hertz(n), b->address, b->sent); } b->state = 0; b->sent = 0; }
static void iic_next(int n) {               // the bus is free for the next thing
  Iic* b = iic + n;
  if (b->full) { b->byte = b->wait; b->full = false; b->held = true; I(n, ICSR2) |= 0x80; iic_event(n, 1, 0x80); iic_do(n, DO_BYTE, 9); return; }
  if (b->stop) { b->stop = false; iic_do(n, DO_STOP, 1); return; }
  I(n, ICSR2) |= 0x40; iic_event(n, 2, 0x40);
}
static void iic_fire(int n) {
  Iic* b = iic + n; int what = iic_does[n]; iic_does[n] = 0; set_alarm(A_IIC + n, NEVER);
  if (what == DO_START) { iic_leave(n); b->state = 1; b->full = b->held = false; I(n, ICCR2) = (I(n, ICCR2) & ~6) | 0xe0; I(n, ICSR2) = (I(n, ICSR2) | 0x84) & ~0x50; iic_event(n, 3, 4); iic_event(n, 1, 0x80); if (b->stop) { b->stop = false; iic_do(n, DO_STOP, 1); } }
  else if (what == DO_STOP) { iic_leave(n); I(n, ICCR2) = 0; I(n, ICSR2) = (I(n, ICSR2) | 8) & ~0xc0; b->stop = b->full = b->held = false; iic_event(n, 3, 8); }
  else if (what == DO_BYTE) {
    uint8_t byte = b->byte; bool yes = true; b->held = false;
    if (b->state == 1) {
      b->address = byte >> 1; yes = iic_sda(n) >= 0 && iic_scl(n) >= 0 && host_find(now_t(), iic_sda(n), iic_scl(n), iic_hertz(n), b->address);
      b->state = !yes ? 4 : byte & 1 ? 3 : 2; b->sent = 0;
      if (byte & 1) {
        I(n, ICCR2) &= ~0x20; I(n, ICSR2) &= ~0xc0;
        if (yes) {
          b->wanted = read_wanted > 0 && read_wanted <= 256 ? read_wanted : 1; read_wanted = 0; b->got = 0; memset(letter, 255, b->wanted);
          host_read(now_t(), iic_sda(n), iic_scl(n), iic_hertz(n), b->address, b->wanted); memcpy(b->data, letter, b->wanted);
          I(n, ICSR2) |= 0x20; iic_event(n, 0, 0x20); return;
        }
      }
    } else if (b->state == 2) { if (b->sent < (int)sizeof b->data) b->data[b->sent++] = byte; }
    if (!yes) { I(n, ICSR2) |= 0x10; I(n, ICMR3) |= 4; b->full = false; iic_event(n, 3, 0x10); if (b->stop) { b->stop = false; iic_do(n, DO_STOP, 1); } return; }
    I(n, ICMR3) &= ~4; iic_next(n);
  } else if (what == DO_READ) {
    if (b->got >= b->wanted) { b->wanted = 1; b->got = 0; memset(letter, 255, 1); host_read(now_t(), iic_sda(n), iic_scl(n), iic_hertz(n), b->address, 1); b->data[0] = letter[0]; }   // it reads more than it said: one by one
    I(n, ICDRR) = b->data[b->got++]; I(n, ICSR2) |= 0x20; iic_event(n, 0, 0x20);
    if (b->stop) { b->stop = false; iic_do(n, DO_STOP, 1); }
  }
}
static uint32_t iic_read(uint32_t at, int size) {
  int n = at >> 8 & 1; Iic* b = iic + n;
  if ((at & 0xff) == ICDRR) {
    uint32_t x = I(n, ICDRR); bool had = I(n, ICSR2) & 0x20; I(n, ICSR2) &= ~0x20;
    if (had && b->state == 3) { if (b->stop) { b->stop = false; if (!iic_does[n]) iic_do(n, DO_STOP, 1); } else if (!iic_does[n] && I(n, ICCR2) & 0x80) iic_do(n, DO_READ, 9); }
    return x;
  }
  if ((at & 0xff) == ICCR1) return (I(n, ICCR1) & ~3) | 3;    // both lines are HIGH: nobody holds the bus
  return io_get(at, size);
}
static void iic_write(uint32_t at, uint32_t x, int size) {
  int n = at >> 8 & 1; Iic* b = iic + n;
  switch (at & 0xff) {
    case ICCR1: I(n, ICCR1) = x; if (x & 0x40) { I(n, ICCR2) = 0; I(n, ICSR2) = 0; b->state = 0; b->full = b->stop = b->held = false; iic_does[n] = 0; set_alarm(A_IIC + n, NEVER); } return;
    case ICCR2:
      if (x & 2 && !(I(n, ICCR2) & 0x80)) { I(n, ICCR2) |= 2; iic_do(n, DO_START, 1); }
      if (x & 4 && I(n, ICCR2) & 0x80) { I(n, ICCR2) |= 4; iic_do(n, DO_START, 1.5); }
      if (x & 8 && I(n, ICCR2) & 0x80) { if (iic_does[n]) b->stop = true; else if (b->state == 3 && I(n, ICSR2) & 0x20) b->stop = true; else iic_do(n, DO_STOP, 1); }
      return;
    case ICSR2: I(n, ICSR2) &= x | 0xc0; if (!(x & 0x20) && I(n, ICSR2) & 0x20) I(n, ICSR2) &= ~0x20; return;
    case ICIER: { int old = I(n, ICIER); I(n, ICIER) = x; int on = x & ~old; if (on & 0x80 && I(n, ICSR2) & 0x80 && I(n, ICCR2) & 0x80) iic_event(n, 1, 0x80); if (on & 0x40 && I(n, ICSR2) & 0x40) iic_event(n, 2, 0x40); return; }
    case ICDRT:
      I(n, ICDRT) = x; I(n, ICSR2) &= ~0xc0;
      if (b->held) { b->wait = x; b->full = true; } else if (b->state) { b->byte = x; b->held = true; I(n, ICSR2) |= 0x80; iic_event(n, 1, 0x80); iic_do(n, DO_BYTE, 9); }
      return;
    default: io_put(at, x, size);
  }
}

// ---- SPI ----
typedef struct { bool busy, full, came; uint32_t shift, wait, in, next; bool two; int64_t end; } Spi;
static Spi spi[2];
#define P(n, r) IO8(0x40072000 + 0x100 * (n) + (r))
#define P16(n, r) IO16(0x40072000 + 0x100 * (n) + (r))
static int spi_bits(int n) { int b = P16(n, 0x10) >> 8 & 15; return b == 0 ? 20 : b == 1 ? 24 : b < 4 ? 32 : b < 8 ? 8 : b + 1; }
static void spi_event(int n, int which) { raise_event(E_SPI + 5 * n + which); }                       // 0 RXI, 1 TXI, 2 idle, 3 error, 4 the end
static void spi_go(int n) {
  Spi* s = spi + n; int cmd = P16(n, 0x10), bits = spi_bits(n);
  s->busy = true; double bit = 2.0 * (P(n, 10) + 1) * (1 << (cmd >> 2 & 3)); set_alarm(A_SPI + n, m.cycles + (int64_t)(bits * bit));
}
static uint32_t spi_exchange(int n, uint32_t x, int bits) {
  int sck = bus_pin(BY_SPI, n, SCK), miso = bus_pin(BY_SPI, n, MISO), mosi = bus_pin(BY_SPI, n, MOSI); bool low_first = P16(n, 0x10) & 0x1000, swap = P(n, 0x20) & 1; uint32_t back = 0;
  int count = (bits + 7) / 8;
  for (int i = 0; i < count; i++) {
    int at = low_first != (swap && count > 1) ? i : count - 1 - i; uint8_t byte = x >> 8 * at;
    int got = host_spi(now_t(), sck, miso, mosi, low_first ? turned(byte) : byte); back |= (uint32_t)(uint8_t)(low_first ? turned(got) : got) << 8 * at;
  }
  return back;
}
static void spi_fire(int n) {
  Spi* s = spi + n; set_alarm(A_SPI + n, NEVER); s->busy = false;
  uint32_t back = spi_exchange(n, s->shift, spi_bits(n));
  if (!(P(n, 0) & 2)) { if (s->came) P(n, 3) |= 1; else { s->in = back; s->came = true; } if (P(n, 0) & 0x80) spi_event(n, 0); }
  if (s->full) { s->shift = s->wait; s->full = false; spi_go(n); if (P(n, 0) & 0x20) spi_event(n, 1); }
  else { P(n, 3) &= ~2; if (P(n, 15) & 2) spi_event(n, 2); spi_event(n, 4); }
}
static uint32_t spi_read(uint32_t at, int size) {
  int n = at >> 8 & 1; Spi* s = spi + n;
  if ((at & 0xff) >= 4 && (at & 0xff) < 8) { s->came = false; return size == 4 ? s->in : size == 2 ? s->in & 0xffff : s->in & 255; }
  if ((at & 0xff) == 3) return (P(n, 3) & 0x5d) | s->came << 7 | !s->full << 5 | s->busy << 1;
  return io_get(at, size);
}
static void spi_write(uint32_t at, uint32_t x, int size) {
  int n = at >> 8 & 1; Spi* s = spi + n;
  if ((at & 0xff) >= 4 && (at & 0xff) < 8) { if (!(P(n, 0) & 0x40)) return; if (s->busy) { s->wait = x; s->full = true; } else { s->shift = x; spi_go(n); if (P(n, 0) & 0x20) spi_event(n, 1); } return; }
  if ((at & 0xff) == 3) { P(n, 3) &= x; return; }
  uint32_t old = P(n, 0); io_put(at, x, size);
  if ((at & 0xff) == 0) { if (!(x & 0x40)) { s->busy = s->full = s->came = false; set_alarm(A_SPI + n, NEVER); } if (x & ~old & 0x20 && x & 0x40) spi_event(n, 1); }
}
