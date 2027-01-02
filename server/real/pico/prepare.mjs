// The chips of the Pico series (RP2040 and RP2350) come from the open source emulator rp2350js.
// Its makers publish it as TypeScript and, made from the same source, as one C file: rp2350js-c.h.
// This script takes that C file and writes a changed copy that our chip.c includes. Every change is listed here with its reason,
// and every change has to fit: when the makers release a new file, the script stops at the first place that looks different.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

export const SOURCE = {
  file: 'rp2350js-c.h', version: '2.0.1', license: 'MIT',
  sha256: '286e96d5c0532b5fdfa7fddaf74c2698aff3e839afba8276c7a6419d9a46742f',
};

/** The body of a C function, from its first line to its closing bracket. */
function find(lines, name) {
  const from = lines.findIndex((l) => /^[a-z].*\{$/.test(l) && l.includes(` ${name}(`));
  if (from < 0) throw new Error(`prepare: there is no function ${name}`);
  let to = from; while (lines[to] !== '}') to++;
  return [from, to];
}

/**
 * 1. Functions inside functions are an extension of GCC that clang does not have. They become ordinary functions,
 *    which get the variables they use from outside as extra parameters.
 */
function lift(lines) {
  const head = /^  (int32_t|void) (\w+)\((.*)\) \{$/, out = [];
  const outside = {
    addWithFlags: [['M33Registers* regs', 'regs']], subWithFlags: [['M33Registers* regs', 'regs']],
    writeRd: [['M33Registers* regs', 'regs'], ['int32_t* deltaP', '&deltaCycles']], w: [],
  };
  let top = 0, undo = [], count = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = head.exec(lines[i]);
    if (!m) {
      if (/^\w.*\{$/.test(lines[i])) top = out.length;
      out.push(lines[i]);
      if (lines[i] === '}' && undo.length) { out.push(...undo.map((n) => `#undef ${n}`)); undo = []; }
      continue;
    }
    const inside = [];
    for (let depth = 1; ;) {
      const line = lines[++i];
      depth += line.split('{').length - line.split('}').length;
      if (!depth) break;
      inside.push(line);
    }
    const [, type, name, list] = m, names = list.split(',').map((p) => p.trim().split(' ').pop()), text = inside.join('\n');
    const extra = outside[name] || [['CortexM33Core* core', 'core'], ['M33Registers* regs', 'regs'], ['int32_t rd', 'rd'],
      ...(text.includes('sBit') ? [['bool sBit', 'sBit'], ['bool teCarry', 'teCarry']] : [['bool setFlags', 'setFlags'], ['bool shiftCarry', 'shiftCarry']])];
    const own = `inner${++count}`;
    out.splice(top, 0, `static inline ${type} ${own}(${[...extra.map((e) => e[0]), list].join(', ')}) {`, text.replaceAll('(deltaCycles++)', '((*deltaP)++)'), '}');
    top += 3;
    out.push(`#define ${name}(${names.map((n) => 'p_' + n).join(', ')}) ${own}(${[...extra.map((e) => e[1]), ...names.map((n) => 'p_' + n)].join(', ')})`);
    undo.push(name);
  }
  if (count !== 7) throw new Error(`prepare: ${count} inner functions instead of 7`);
  return out;
}

export function prepare(text) {
  const sum = createHash('sha256').update(text).digest('hex');
  if (sum !== SOURCE.sha256) throw new Error(`prepare: this is not ${SOURCE.file} of version ${SOURCE.version}`);
  let lines = lift(text.split('\n'));
  /** Replaces a piece of text that has to be there exactly `times` times. */
  const change = (from, to, times = 1, name) => {
    const [a, b] = name ? find(lines, name) : [0, lines.length - 1];
    let all = lines.slice(a, b + 1).join('\n'), n = 0;
    all = all.replaceAll(from, (...m) => { n++; return typeof to === 'function' ? to(...m) : to; });
    if (n !== times) throw new Error(`prepare: ${n} places instead of ${times} for ${from}`);
    lines = [...lines.slice(0, a), ...all.split('\n'), ...lines.slice(b + 1)];
  };
  /** Gives a function a new body. */
  const body = (name, text) => { const [a, b] = find(lines, name); lines = [...lines.slice(0, a + 1), text, ...lines.slice(b)]; };

  // 2. The translation to C could not translate one line of the timer SysTick: the program stopped at its first interrupt.
  change(/\(__extension__\(\{ fprintf\(stderr, "cts2c: unsupported: %s\\n", "iface assign \[src\/peripherals\/ppb_rp2350[^\n]*/g,
    '((CortexM33Core*)core.obj)->interruptsUpdated = true; chip_wake(core.obj);', 1, 'SystickAlarmCallback_fire');
  //    It did not wake a sleeping core either. And the timer has to start with its value, not with 0: the first tick came after 2^24 steps.
  change('Timer32_enable_set(st->systickTimer, (((int32_t)(value) & (int32_t)(1)) != 0));',
    'if ((value & 1) && !Timer32_enable_get(st->systickTimer) && !Timer32_counter_get(st->systickTimer)) Timer32_set(st->systickTimer, st->systickReload, false);\n  Timer32_enable_set(st->systickTimer, (value & 1) != 0);', 1, 'RPPPB2350_writeUint32ViaCore');
  change('Timer32_set(st->systickTimer, 0, false);', 'Timer32_set(st->systickTimer, Timer32_enable_get(st->systickTimer) ? st->systickReload : 0, false);', 1, 'RPPPB2350_writeUint32ViaCore');
  // 3. WebAssembly checks the type of a function that is called through a table. Three did not fit to their table.
  change('static void RP2350OTPData_writeUint32(RP2350OTPData* self);', 'static void RP2350OTPData_writeUint32(RP2350OTPData* self, int32_t offset, int32_t value);');
  change('static void RP2350OTPData_writeUint32(RP2350OTPData* self) {', 'static void RP2350OTPData_writeUint32(RP2350OTPData* self, int32_t offset, int32_t value) {');
  for (const pwm of ['RPPWM', 'RPPWM__RP2040']) {
    change(`.writeUint32 = (void*)${pwm}_writeUint32,`, `.writeUint32 = (void*)${pwm}_write,`);
    change(`static int32_t ${pwm}_writeUint32(${pwm}* self, int32_t offset, int32_t value);`,
      `static int32_t ${pwm}_writeUint32(${pwm}* self, int32_t offset, int32_t value);\nstatic void ${pwm}_write(${pwm}* self, int32_t offset, int32_t value) { ${pwm}_writeUint32(self, offset, value); }`);
  }
  // 4. A listener of a pin does not learn which pin it was. Ours is a function of chip.c: chip_pin(number, level).
  for (const pin of ['GPIOPin', 'GPIOPin__RP2040']) change('(self->lastValue = value);', '(self->lastValue = value); chip_pin(self->index, value, (void*)self);', 1, `${pin}_checkForUpdates`);
  // 5. Code that changes while the program runs: our fast core keeps decoded instructions, so it has to know about every write to the RAM.
  body('RP2350_invalidateSramDecode', '  chip_changed(address - RAM_START_ADDRESS, len);');
  body('RP2350_invalidatePsramDecode', '');
  body('RP2350_invalidateDecodeCache', '  chip_flash(0, FLASH_SIZE__rp2350);');
  for (const chip of ['RP2040', 'RP2350']) body(`${chip}_invalidateFlashDecode`, '  chip_flash(address & 0xffffff, len);');
  for (const name of ['RP2040_writeUint32', 'RP2040_writeUint16', 'RP2040_writeUint8']) {
    change(/address \+ RAM_START_ADDRESS|\(address - RAM_START_ADDRESS\)/g, '(chip_changed(address - RAM_START_ADDRESS, 4), address - RAM_START_ADDRESS)', 1, name);
  }
  //    And our PIO blocks jump over quiet time, so they have to be up to date before somebody uses one of their registers.
  for (const pio of ['RPPIO', 'RPPIO__RP2040']) {
    change(`static void ${pio}_writeUint32(${pio}* self, int32_t offset, int32_t value) {`, (all) => `${all}\n  chip_pio();`);
    change(`static int32_t ${pio}_readUint32(${pio}* self, int32_t offset) {`, (all) => `${all}\n  chip_pio();`);
  }
  //    The serial ports send every byte at once. How many still wait, chip.c knows.
  for (const uart of ['RPUART', 'RPUART__RP2040']) change(/^  return (.*);$/gm, (all, flags) => `  return chip_uart(self->base.rpchip->uart[1] == self, ${flags});`, 1, `${uart}_flags_get`);
  // 6. The memory for decoded RISC-V instructions (80 MB): we use only the Arm cores.
  change(/self->(flash|sram|psram)Decode = calloc\([^;]*sizeof\(uint64_t\)\)/g, (_, which) => `self->${which}Decode = calloc(1, sizeof(uint64_t))`, 3, 'RP2350_new');

  // 11. The FPU of the RP2350. Its times were numbers of 32 bits: after 14 seconds it did not wait any more. Nobody noted that the program uses it: so an interrupt
  //    with a calculation destroyed the numbers of the program below. And an interrupt inside such an interrupt was called a mistake of the program.
  change('  int32_t ready =', '  int64_t ready =', 1, 'fpWait');
  change('  int32_t issue = (core->cycles + wait);', '  int64_t issue = (core->cycles + wait);', 1, 'fpuTiming');
  change('  M33Registers* regs = core->regs;', '  M33Registers* regs = core->regs;\n  if (!(regs->control & CONTROL_FPCA)) { CortexM33Core_flushLazyFp(core); regs->control |= CONTROL_FPCA; }', 1, 'fpuExecuteInner');
  change('if ((hadFpFrame ? ((!lspact) ? (st->fpcar == 0) : (!lspact)) : lspact)) {', 'if (hadFpFrame && !lspact && st->fpcar == 0) {', 1, 'CortexM33Core_exceptionReturn');
  //    VPUSH and its family with a wrong number of registers wrote behind the end of the list.
  change('; (i < count); (i++)', '; (i < count && sd + i < 32); (i++)', 1, 'fpuExecuteInner');
  change('; (i < imm8); (i++)', '; (i < imm8 && sd + i < 32); (i++)', 2, 'fpuExecuteInner');
  // 12. LDREX forgot the number in the instruction that is added to the address, and STREX too.
  change('  int32_t base = ((uint32_t)(regs->r[rn]) >> (0));\n  if ((op1 == 5)) {', '  int32_t base = ((uint32_t)(regs->r[rn] + (op1 < 6 ? (hw1 & 255) * 4 : 0)) >> (0));\n  if ((op1 == 5)) {', 1, 'executeThumb32');
  // 13. An address where nothing is: the real RP2040 stops with a hard fault. The emulator only read ones. (On the RP2350 it stops already.)
  //     And what it does not have: the registers of the flash cache. chip.c does both.
  change('  return 4294967295u;', '  return chip_other_read(address);', 1, 'RP2040_readUint32');
  change(/  \/\* TODO: log [^\n]*Write to undefined address[^\n]*/g, '  chip_other_write(address, value);', 1, 'RP2040_writeUint32');
  // 14. The chip is the version B2, as on all boards since 2021. For an older one, the USB code of the Arduino package takes GPIO 15 for a moment.
  change('  return 268445991;', '  return 0x20002927;', 1, 'RP2040SysInfo_readUint32');
  // 15. The RP2350 has 4 bits for the priority of an interrupt. The emulator used 3, and FreeRTOS, which needs the level 0x10, did not start.
  change('(int32_t)(224)', '(int32_t)(240)', 2, 'CortexM33Core_checkForInterrupts');
  change('(int32_t)(224)', '(int32_t)(240)', 4, 'CortexM33Core_exceptionPriority');
  change(/\(regs->basepri = \(\(int32_t\)\(value\) & \(int32_t\)\(255\)\)\);/g, '(regs->basepri = ((int32_t)(value) & (int32_t)(240)));', 2);
  // 16. The registers with these priorities (NVIC_IPR) start at 0xE000E400. The emulator of the RP2350 had them at 0xE000E500, so every priority stayed 0, the highest
  //     one, and BASEPRI held no interrupt back. FreeRTOS locks with BASEPRI: an interrupt came into the middle of it and waited forever for a lock of its own core.
  //     The RP2040 has the same name for another number, which is right.
  for (const name of ['RPPPB2350_readUint32ViaCore', 'RPPPB2350_writeUint32ViaCore']) {
    change('(NVIC_BASE + NVIC_IPR0)', '(NVIC_BASE + 0x300)', 2, name); change('(NVIC_BASE + NVIC_IPR_LAST)', '(NVIC_BASE + 0x33f)', 1, name);
  }
  // 17. What ends the sleep of a core, WFE or WFI. The rules are in locks.h. On the RP2040, an interrupt came into a part of the program that had switched the interrupts off,
  //     when the core slept there, and the timer SysTick, which is the clock of FreeRTOS, did not wake its core. On the RP2350, an interrupt that BASEPRI or PRIMASK holds back ended
  //     WFE. On both, WFI ended with an event, and SEV was no event for the own core.
  for (const core of ['CortexM0Core', 'CortexM33Core']) body(`${core}_fireSEV`, `  chip_event(self);\n  ${core === 'CortexM33Core' ? 'if (!self->otherCore->heldInReset) ' : ''}chip_event(self->otherCore);`);
  change('  (self->eventRegistered = false);\n  } else {\n  (self->waiting = true);', '  (self->eventRegistered = false);\n  } else {\n  (self->waiting = chip_rest(self, false));', 1, 'CortexM0Core_executeInstruction');
  change('(self->waiting = true);', '(self->waiting = chip_rest(self, true));', 1, 'CortexM0Core_executeInstruction');
  change('(core->waiting = true);', '(core->waiting = chip_rest(core, false));', 1, 'handleHint');
  change('(core->waiting = (!CortexM33Core_wakeEventPending(core)));', '(core->waiting = chip_rest(core, true));', 1, 'handleHint');
  change('  if ((self->waiting && CortexM0Core_checkForInterrupts(self))) {\n  (self->waiting = false);\n  }', '  chip_wake(self);', 1, 'CortexM0Core_setInterrupt');
  change('  if ((self->waiting && (((int32_t)(st->nvicEnabled[bank]) & (int32_t)(mask)) != 0))) {\n  (self->waiting = false);\n  }', '  chip_wake(self);', 1, 'CortexM33Core_setInterrupt');
  change('(RP2040_core0_get(rpchip)->interruptsUpdated = true);', '(RP2040_core0_get(rpchip)->interruptsUpdated = true); chip_wake(RP2040_core0_get(rpchip));', 1, 'RPPPB_fire');
  //     And as on the RP2350 (change 2), SysTick has to start with its value, not with 0: the first tick came after 2^24 steps, 84 ms at 200 MHz.
  change('  Timer32_enable_set(self->systickTimer,', '  if ((value & 1) && !Timer32_enable_get(self->systickTimer) && !Timer32_counter_get(self->systickTimer)) Timer32_set(self->systickTimer, self->systickReload, false);\n  Timer32_enable_set(self->systickTimer,', 1, 'RPPPB_writeUint32ViaCore');
  change('Timer32_set(self->systickTimer, 0, false);', 'Timer32_set(self->systickTimer, Timer32_enable_get(self->systickTimer) ? self->systickReload : 0, false);\n  (self->systickCountFlag = false);', 1, 'RPPPB_writeUint32ViaCore');
  // 18. LDREX and STREX, the locks of the RP2350: a write of the other core ends the reservation of LDREX. Both cores could get the same lock. This is in locks.h, too.
  change('(core->exclusiveOpen = true);', '(core->exclusiveOpen = true); chip_reserve(core, base);', 2, 'executeThumb32');
  change('  storeSized(core, addr, size, value);', '  storeSized(core, addr, size, value);\n  chip_event(core);', 1, 'storeExclusive');
  change('static void storeSized(CortexM33Core* core, int32_t addr, int32_t size, int32_t value) {', (all) => `${all}\n  chip_stored(core, addr);`, 1, 'storeSized');
  // 7. The table of peripherals has 5 MB of entries, and an address behind its end read foreign memory. In JavaScript it finds nothing.
  for (const [chip, size] of [['RP2040', 328449], ['RP2350', 329217]]) {
    change(`calloc(${size}, sizeof(Peripheral))`, (all) => all); // has to be there
    body(`${chip}_findPeripheral`, `  uint32_t at = (address >> 14) << 2;\n  return at < ${size} ? self->peripherals[at] : (Peripheral){ 0 };`);
  }
  // 8. A program that writes to the ROM or straight to the flash crashes on a real RP2040. The emulator changed the content.
  change('(bootrom[(address / 4)] = value);', 'chip_stop();', 1, 'RP2040_writeUint32');
  // 9. Four flags of the Cortex-M0+ were wrong in rare cases: the carry of a shift to the left by more than 32, of a shift to the right by 0, and the carry and
  //    overflow of ADCS and SBCS when the carry in makes the second number overflow (sums of 64 bits).
  change('(self->C = (shiftCount ? (!(!((int32_t)(input) & (int32_t)(((int32_t)((uint32_t)(1) << (((int32_t)((32 - shiftCount))) & 31))))))) : self->C));',
    '(self->C = (shiftCount ? shiftCount <= 32 && (input >> ((32 - shiftCount) & 31) & 1) : self->C));', 1, 'CortexM0Core_executeInstruction');
  change('(self->C = (((int32_t)(input) & (int32_t)(((int32_t)((uint32_t)(1) << (((int32_t)((shiftN - 1))) & 31))))) ? true : false));',
    '(self->C = shiftN ? input >> (shiftN - 1) & 1 : self->C);', 2, 'CortexM0Core_executeInstruction');
  change('(self->C = ((shiftAmount <= 32) ? (!(!((int32_t)(((uint32_t)(input) >> (((int32_t)((shiftAmount - 1))) & 31))) & (int32_t)(1)))) : false));',
    '(self->C = shiftAmount == 0 ? self->C : shiftAmount <= 32 ? input >> (shiftAmount - 1) & 1 : 0);', 1, 'CortexM0Core_executeInstruction');
  change(/(int32_t result = [^\n]*\(32 - shift\)[^\n]*\n[^\n]*\n[^\n]*\n[^\n]*\n)[^\n]*/g, (all, before) => before + '  if (self->registers[Rm] & 255) self->C = (uint32_t)result >> 31;', 1, 'CortexM0Core_executeInstruction');
  const addition = (x, y) => `{ uint32_t x = ${x}, y = ${y}; uint64_t sum = (uint64_t)x + y + (self->C ? 1 : 0); uint32_t r = (uint32_t)sum; self->registers[Rdn] = r; self->N = r >> 31; self->Z = r == 0; self->C = sum >> 32; self->V = (~(x ^ y) & (x ^ r)) >> 31 & 1; }`;
  change('(self->registers[Rdn] = CortexM0Core_addUpdateFlags(self, self->registers[Rm], (self->registers[Rdn] + (self->C ? 1 : 0))));', addition('self->registers[Rdn]', 'self->registers[Rm]'), 1, 'CortexM0Core_executeInstruction');
  change('(self->registers[Rdn] = CortexM0Core_substractUpdateFlags(self, self->registers[Rdn], (self->registers[Rm] + (1 - (self->C ? 1 : 0)))));', addition('self->registers[Rdn]', '~self->registers[Rm]'), 1, 'CortexM0Core_executeInstruction');
  // 10. The two boot ROMs are not part of the file. The one of the RP2350 (BSD-3-Clause) is a file of its own that we load; the one of
  //    the RP2040 has parts that may only run on a real RP2040, so we wrote our own (rom2040.h). For tests against the emulator they can stay.
  change(/^static const uint32_t (bootromB1|bootrom_rp2350)\[\] = \{(.*)\};$/gm, (all, name) => `#ifdef WITH_ROMS\n${all}\n#else\nstatic const uint32_t ${name}[] = {0};\n#endif`, 2);

  // chip.c brings the C library, or the little that we need of it.
  change(/^#include <[a-z]+\.h>$/gm, '', 7);

  return `// Made by prepare.mjs from ${SOURCE.file} of rp2350js ${SOURCE.version} (${SOURCE.license}). Do not edit.\n` + lines.join('\n');
}

/** The official boot ROM: bootrom-combined.bin of the release A4, https://github.com/raspberrypi/pico-bootrom-rp2350/releases/tag/A4 */
export const ROM = { release: 'A4', sha256: 'c5f9c48c6539f043c423344a53ceaea3774dd1e4c337af49da741a5d259c84bc', at: 0x7df0, revision: 0xc6cdb171 };

/** The boot ROM of the RP2350 as bytes. rp2350js has it from a real chip. There, only the number of the source version is another one: 4 bytes, and no program uses them to run.
 *  We write the number of the official release, and then the whole file must be the official one. */
export function rom2350(text) {
  const rom = Buffer.from(Uint32Array.from(/^static const uint32_t bootrom_rp2350\[\] = \{(.*)\};$/m.exec(text)[1].split(',').map(Number)).buffer);
  rom.writeUInt32LE(ROM.revision, ROM.at);
  if (createHash('sha256').update(rom).digest('hex') !== ROM.sha256) throw new Error(`prepare: this boot ROM is not the official release ${ROM.release}`);
  return rom;
}

if (import.meta.main ?? process.argv[1]?.endsWith('prepare.mjs')) {
  const [from, to] = process.argv.slice(2);
  writeFileSync(to, prepare(readFileSync(from, 'utf8')));
}
