// Our half of the comparison in same.c
#define CORE_ONLY
#include "../chip.c"
#include <stdio.h>
typedef struct { uint32_t r[16], s[32], fpscr, flags; int over; } State;
void ours(const uint16_t* code, int size, uint8_t* data, State* s, int trace) {
  memcpy(ram + 0x1000, code, size); forget_ram(0x1000, size); memcpy(ram + 0x4000, data, 8192);
  m = (Core){ .fpu = true }; memcpy(m.r, s->r, 64); memcpy(m.s, s->s, 128); m.r[15] = 0x20001000; m.fpscr = s->fpscr; set_flags(s->flags); fault = 0; attention = false; ccr = 0x200; zero_stops = false;
  s->over = 2; one_step = trace || code[5] & 1; // every second program runs step by step, as with interrupts
  for (int i = 0; i < 400; i++) {
    uint32_t pc = m.r[15]; if (pc < 0x20001000 || pc >= 0x20001000 + size) break;
    if (*(uint16_t*)(ram + (pc - 0x20000000)) == 0xe7fe) { s->over = 1; break; }
    if (trace) printf("  ours   %08x %04x %04x flags %08x r %x %x %x %x %x %x %x %x fpus %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x %08x\n", pc, *(uint16_t*)(ram + (pc & 0xffff)), *(uint16_t*)(ram + (pc & 0xffff) + 2), get_xpsr() & 0xf80f0000, m.r[0], m.r[1], m.r[2], m.r[3], m.r[4], m.r[5], m.r[6], m.r[7], m.s[0], m.s[1], m.s[2], m.s[3], m.s[4], m.s[5], m.s[6], m.s[7], m.s[8], m.s[9], m.s[10], m.s[11], m.s[12], m.s[13], m.s[14], m.s[15]);
    run_core(m.cycles + 20); attention = false;
    if (fault) break;
  }
  memcpy(s->r, m.r, 64); memcpy(s->s, m.s, 128); s->fpscr = m.fpscr & 0xf0000000; s->flags = get_xpsr() & 0xf80f0000; memcpy(data, ram + 0x4000, 8192);
}
