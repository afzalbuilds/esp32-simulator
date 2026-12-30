// The USB port of the Uno R4 Minima and the Nano R4 (USBFS), and the computer at its other end. The program brings its own USB driver.
// The computer asks for the descriptors as every computer does, opens the serial port, and then only text goes through.
#define U16(off) IO16(0x40090000 + (off))
enum { SYSCFG = 0, DVSTCTR0 = 8, CFIFO = 0x14, D0FIFO = 0x18, D1FIFO = 0x1c, CFIFOSEL = 0x20, INTENB0 = 0x30, BRDYENB = 0x36, BEMPENB = 0x3a, INTSTS0 = 0x40, BRDYSTS = 0x46, BEMPSTS = 0x4a, FRMNUM = 0x4c, USBADDR = 0x50, USBREQ = 0x54, DCPCTR = 0x60, PIPESEL = 0x64, PIPECFG = 0x68, PIPEMAXP = 0x6c, PIPEPERI = 0x6e, PIPE1CTR = 0x70 };
#define PIPECTR(p) U16((p) ? PIPE1CTR - 2 + 2 * (p) : DCPCTR)
#define US 48                               // cycles in a microsecond
typedef struct { uint8_t bytes[256]; int count, at; bool ready; } Packet;     // ready: it waits for the computer, or for the program
static Packet pipes[10], ep0_out;           // pipe 0 has two: pipes[0] goes to the computer, ep0_out comes from there
static uint16_t pipe_cfg[10], pipe_max[10], pipe_peri[10]; static int packets_left[10];
static Queue usb_queue; static bool usb_plugged = true;
static int usb_step, usb_got, usb_wants, usb_busy, usb_total, usb_acm, usb_in, usb_out; static uint8_t usb_reply[1024]; static bool usb_open;   // usb_busy: 0 no request, 1 the program reads the request, 2 data comes, 3 data goes, 4 only the end is missing

static uint32_t usb_state(void) { return (U16(INTSTS0) & 0xfaff) | (U16(BRDYSTS) & U16(BRDYENB) ? 0x100 : 0) | (U16(BEMPSTS) & U16(BEMPENB) ? 0x400 : 0) | (usb_plugged ? 0x80 : 0); }
static void usb_tell(void) { if (usb_state() & U16(INTENB0) & 0xff00) raise_event(E_USB); }
static void usb_soon(int us) { int64_t at = m.cycles + us * US; if (alarms[A_USB] > at) set_alarm(A_USB, at); }
static void usb_request(int type, int request, int value, int index, int length) {
  U16(USBREQ) = type | request << 8; U16(USBREQ + 2) = value; U16(USBREQ + 4) = index; U16(USBREQ + 6) = length;
  pipes[0].ready = ep0_out.ready = false; pipes[0].count = 0; PIPECTR(0) = 0x8000; usb_got = 0; usb_wants = length;
  usb_busy = !length ? 4 : type & 0x80 ? 2 : 3;
  U16(INTSTS0) = (U16(INTSTS0) & ~7) | 0x808 | (usb_busy == 2 ? 1 : usb_busy == 3 ? 3 : 5); usb_tell();
}
static void usb_done(void) { usb_busy = 0; usb_step++; U16(INTSTS0) = (U16(INTSTS0) & ~7) | 0x800; usb_tell(); usb_soon(300); }
/** Looks for the serial port in the description of the board. */
static void usb_look(void) {
  int kind = 0; usb_acm = usb_in = usb_out = -1;
  for (int i = 0; i + 2 < usb_got && usb_reply[i]; i += usb_reply[i]) {
    uint8_t* d = usb_reply + i;
    if (d[1] == 4) { kind = d[5]; if (kind == 2) usb_acm = d[2]; } else if (d[1] == 5 && kind == 10) { if (d[2] & 0x80) usb_in = d[2] & 15; else usb_out = d[2] & 15; }
  }
}
static void usb_next(void) {
  switch (usb_step) {
    case 0: if (U16(SYSCFG) & 0x10) { usb_step++; usb_soon(5000); } return;                          // the program has connected its pull-up resistor
    case 1: U16(DVSTCTR0) = (U16(DVSTCTR0) & ~7) | 2; U16(INTSTS0) = (U16(INTSTS0) & ~0x70) | 0x1010; usb_tell(); usb_step++; usb_soon(5000); return;  // the reset of the bus
    case 2: U16(USBADDR) = 5; U16(INTSTS0) = (U16(INTSTS0) & ~0x70) | 0x1020; usb_tell(); usb_step++; usb_soon(2000); return;                         // the chip takes its address without the program
    case 3: usb_request(0x80, 6, 0x100, 0, 18); return;
    case 4: usb_request(0x80, 6, 0x200, 0, 9); return;
    case 5: usb_total = usb_reply[2] | usb_reply[3] << 8; usb_request(0x80, 6, 0x200, 0, usb_total > 1000 || usb_total < 9 ? 1000 : usb_total); return;
    case 6: usb_look(); U16(INTSTS0) = (U16(INTSTS0) & ~0x70) | 0x30; usb_request(0, 9, 1, 0, 0); return;
    case 7: if (usb_acm < 0) { usb_step = 9; return; } { static const uint8_t coding[7] = { 0x00, 0xc2, 0x01, 0, 0, 0, 8 }; memcpy(usb_reply, coding, 7); } usb_request(0x21, 0x20, 0, usb_acm, 7); return;     // 115200 baud, 8 bits
    case 8: usb_request(0x21, 0x22, 3, usb_acm, 0); return;                                           // "somebody has opened the port"
  }
  usb_open = true;
}
/** What the computer does now: it takes and gives packets. */
static void usb_fire(void) {
  set_alarm(A_USB, NEVER);
  if (!(U16(SYSCFG) & 1)) return;
  int pid = PIPECTR(0) & 3;
  if (usb_busy && pid >= 2) { usb_busy = 0; usb_step++; usb_soon(300); }                              // STALL: the program does not know this request
  else if (usb_busy == 2 && pid == 1 && pipes[0].ready) {
    Packet* p = pipes; p->ready = false; for (int i = 0; i < p->count && usb_got < (int)sizeof usb_reply; i++) usb_reply[usb_got++] = p->bytes[i];
    if (p->count < 64 || usb_got >= usb_wants) usb_busy = 4;
    p->count = 0; U16(BEMPSTS) |= 1; usb_tell(); usb_soon(50);
  } else if (usb_busy == 3 && pid == 1 && !ep0_out.ready) { memcpy(ep0_out.bytes, usb_reply, usb_wants); ep0_out.count = usb_wants; ep0_out.at = 0; ep0_out.ready = true; usb_busy = 4; U16(BRDYSTS) |= 1; usb_tell(); }
  if (usb_busy == 4 && PIPECTR(0) & 4 && pid == 1) { PIPECTR(0) &= ~7; usb_done(); }
  if (!usb_busy && !usb_open) usb_next();
  for (int i = 1; i < 10; i++) {
    Packet* p = pipes + i; bool to_computer = pipe_cfg[i] & 16; int end = pipe_cfg[i] & 15; if ((PIPECTR(i) & 3) != 1 || !pipe_cfg[i]) continue;
    if (to_computer) {
      if (!p->ready) continue;
      if (end == usb_in) for (int k = 0; k < p->count; k++) host_usb(now_t(), p->bytes[k]);
      p->ready = false; p->count = 0; U16(BRDYSTS) |= 1 << i; usb_tell();
    } else if (end == usb_out && usb_open && !p->ready && queued(&usb_queue)) {
      int max = pipe_max[i] & 0x1ff, n = queued(&usb_queue); if (n > max) n = max; if (n > 64) n = 64;
      for (int k = 0; k < n; k++) p->bytes[k] = usb_queue.bytes[usb_queue.out++ & 8191];
      p->count = n; p->at = 0; p->ready = true; if (n < max || (packets_left[i] && !--packets_left[i])) PIPECTR(i) &= ~3;
      U16(BRDYSTS) |= 1 << i; usb_tell(); if (queued(&usb_queue)) usb_soon(60);
    }
  }
}
EXPORT(hear_usb) int hear_usb(int byte) { if (queued(&usb_queue) >= sizeof usb_queue.bytes) return 0; usb_queue.bytes[usb_queue.in++ & 8191] = byte; usb_soon(100); return 1; }

/** The packet that a FIFO register shows now. */
static Packet* fifo_packet(int which) { uint32_t sel = U16(which == 0 ? CFIFOSEL : 0x24 + 4 * which); int p = sel & 15; return p > 9 ? pipes : which == 0 && p == 0 ? (sel & 0x20 ? pipes : &ep0_out) : pipes + p; }
static bool fifo_writes(int which) { uint32_t sel = U16(which == 0 ? CFIFOSEL : 0x24 + 4 * which); int p = sel & 15; return p ? p < 10 && pipe_cfg[p] & 16 : sel & 0x20; }
static void packet_full(int which) { Packet* p = fifo_packet(which); p->ready = true; usb_soon(50); }
static uint32_t usb_read(uint32_t at, int size) {
  int off = at & 0x3ff;
  if (off >= CFIFO && off < 0x20) {
    Packet* p = fifo_packet((off - CFIFO) >> 2); uint32_t x = 0; if (!p->ready) return 0;
    for (int i = 0; i < size && p->at < p->count; i++) x |= (uint32_t)p->bytes[p->at++] << 8 * i;
    if (p->at >= p->count) { p->ready = false; p->count = p->at = 0; usb_soon(30); }
    return x;
  }
  switch (off) {
    case 0x22: case 0x2a: case 0x2e: { int which = off == 0x22 ? 0 : off == 0x2a ? 1 : 2; Packet* p = fifo_packet(which); bool w = fifo_writes(which); return ((w ? !p->ready : p->ready) ? 0x2000 : 0) | (w ? 0 : p->count - p->at); }
    case INTSTS0: return usb_state();
    case PIPECFG: return pipe_cfg[U16(PIPESEL) % 10]; case PIPEMAXP: return pipe_max[U16(PIPESEL) % 10]; case PIPEPERI: return pipe_peri[U16(PIPESEL) % 10];
    case FRMNUM: return (uint32_t)(m.cycles / 48000) & 0x7ff;
    case DCPCTR: return U16(off) | 0x8000;
  }
  if (off >= PIPE1CTR && off < PIPE1CTR + 18) return U16(off) | (pipes[(off - PIPE1CTR) / 2 + 1].ready && pipe_cfg[(off - PIPE1CTR) / 2 + 1] & 16 ? 0x4000 : 0);
  return io_get(at, size);
}
static void usb_write(uint32_t at, uint32_t x, int size) {
  int off = at & 0x3ff;
  if (off >= CFIFO && off < 0x20) {
    int which = (off - CFIFO) >> 2; Packet* p = fifo_packet(which); if (!fifo_writes(which) || p->ready) return;
    for (int i = 0; i < size && p->count < 256; i++) p->bytes[p->count++] = x >> 8 * i;
    int max = p == pipes ? U16(0x5e) & 127 : pipe_max[p - pipes] & 0x1ff; if (p->count >= (max ? max : 64)) packet_full(which);
    return;
  }
  switch (off) {
    case 0x22: case 0x2a: case 0x2e: { int which = off == 0x22 ? 0 : off == 0x2a ? 1 : 2; Packet* p = fifo_packet(which); if (x & 0x4000) { p->ready = false; p->count = p->at = 0; usb_soon(30); } if (x & 0x8000 && fifo_writes(which)) packet_full(which); return; }
    case INTSTS0: U16(off) = (U16(off) & (x | 0x07f7)) & 0xffff; if (usb_state() & U16(INTENB0) & 0xff00) usb_tell(); return;
    case BRDYSTS: case BEMPSTS: case 0x48: U16(off) &= x; return;
    case PIPECFG: pipe_cfg[U16(PIPESEL) % 10] = x; return; case PIPEMAXP: pipe_max[U16(PIPESEL) % 10] = x; return; case PIPEPERI: pipe_peri[U16(PIPESEL) % 10] = x; return;
  }
  io_put(at, x, size);
  if (off == SYSCFG) { if (!(x & 0x10)) { usb_step = usb_busy = 0; usb_open = false; } usb_soon(100); }
  else if (off == INTENB0 || off == BRDYENB || off == BEMPENB) usb_tell();
  else if (off == DCPCTR) usb_soon(30);
  else if (off >= PIPE1CTR && off < PIPE1CTR + 18) { int p = (off - PIPE1CTR) / 2 + 1; if (x & 0x200) { pipes[p].ready = false; pipes[p].count = pipes[p].at = 0; } U16(off) &= ~0x380; packets_left[p] = p < 6 && U16(0x8c + 4 * p) & 0x200 ? U16(0x8e + 4 * p) : 0; usb_soon(30); }
}
static void usb_restart(void) { memset(pipes, 0, sizeof pipes); memset(&ep0_out, 0, sizeof ep0_out); memset(pipe_cfg, 0, sizeof pipe_cfg); memset(pipe_max, 0, sizeof pipe_max); usb_step = usb_busy = 0; usb_open = false; usb_in = usb_out = usb_acm = -1; usb_queue.in = usb_queue.out = 0; }
