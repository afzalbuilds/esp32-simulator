// Real hardware mode: when something goes wrong, an ESP32 writes a text for experts into the Serial Monitor, for example
// "Guru Meditation Error". It stays there, as on a real board. Here the page gets the same news in simple words, with the line of
// the sketch. The numbers after "Backtrace:" are places in the firmware, and a tool of the compiler knows their lines. The newer chips with a
// RISC-V core (C3, C6) have no "Backtrace:": they print their registers and a piece of the stack, and callers() finds the same places there.
// This piece is often too short, so core.mjs sends more of the stack: `more`.
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { callers } from './elf.mjs';

const task = name => name === 'loopTask' ? 'loop()' : `the task "${name}"`;
// The two tasks ipc0 and ipc1 set up interrupts for the other core, for example in attachInterrupt(). On the ESP32-S3 we measured 76 free bytes in ipc1, and an interrupt at this moment needs more than 200.
const fullStack = name => /^ipc[01]$/.test(name) ? `The small task "${name}" of the ESP32 package had no room left in its stack. Usually this is not a mistake in your sketch. On the ESP32-S3 it can happen when attachInterrupt() or a similar function sets up an interrupt, and another interrupt comes at the same moment. A real board runs the same program, so it can happen there, too. The board starts again by itself.`
  : `The stack of ${task(name)} is full. Usual reasons: a function that calls itself again and again, or local variables that are too big.`;
const memory = 'It used memory that it does not own. Usual reasons: an array index that is too big, or a pointer that is still empty.';
const borders = 'It wrote over the end of its memory, or it gave memory back two times. Look at malloc(), free(), new, delete and at arrays that are too small.';

/** The first sentences that a crash can begin with, and what they mean. */
const reasons = [
  [/Stack canary watchpoint triggered \((.+?)\)/, name => fullStack(name)],
  [/A stack overflow in task (.+?) has been detected/, name => fullStack(name)],
  [/^Detected in task "(.+?)" at/, name => fullStack(name)],
  [/Debug exception reason: BREAK instr/, () => 'Two usual reasons. The stack is full, because a function calls itself again and again, or because local variables are too big. Or this line can only go wrong, for example because it divides by 0. Then the compiler puts a stop sign there.'],
  [/panic'ed \(Breakpoint\)/, () => 'This line can only go wrong, so the compiler put a stop sign there. For example, it divides by 0, or it uses an empty pointer.'],
  [/panic'ed \(IntegerDivideByZero\)/, () => 'It divided by zero.'],
  [/panic'ed \((?:Load|Store)(?:\w+| \w+ fault| address misaligned)\)/, () => memory],
  [/panic'ed \((?:InstrFetchProhibited|IllegalInstruction|InstrFetchError|Illegal instruction|Instruction \w+ \w+)\)/, () => 'It went to a place where no program is. Usual reasons: a function without its return line, or a pointer to a function that is still empty.'],
  [/panic'ed \(Interrupt wdt timeout/, () => 'Interrupts were off for too long. Usual reasons: a function for an interrupt that needs too much time, or noInterrupts() without interrupts().'],
  [/panic'ed \(Cache (?:disabled|error)/, () => 'A function for an interrupt ran at a moment when the flash memory was busy. Write IRAM_ATTR in front of its name.'],
  [/^CORRUPT HEAP/, () => borders],
  [/^assert failed: (?:multi_heap|tlsf|block_|remove_free|insert_free)/, () => borders],
  [/^assert failed: (?:xQueue|xTaskPriorityInherit|vQueue)/, () => 'It used a queue or a semaphore that does not exist. Create it before the first use, and look if there was enough memory for it.'],
  [/^assert failed: (\S+) \S+ \((.*)\)$/, (name, text) => `The system found a mistake in ${name}(): ${text}`],
  [/task_wdt: Task watchdog got triggered/, () => 'A task worked for too long without a pause. Write delay(1) into its loop.'],
  [/^abort\(\) was called/, () => 'It stopped itself with abort(). Look at the lines before this one in the Serial Monitor.'],
  [/panic'ed \((.+?)\)/, name => `The chip says: ${name}.`]
];
/** Other texts of the system that need an answer. */
const news = [
  [/SPIFFS: mount failed/, 'SPIFFS'], [/esp_littlefs: mount failed/, 'LittleFS'], [/SPIFFS: .*could not be found/, 'SPIFFS', true], [/esp_littlefs: partition .* could not be found/, 'LittleFS', true]
].map(([sign, name, nowhere]) => [sign, nowhere ? `${name} needs a partition for it. Click the board, open "Tools" and choose a Partition Scheme with SPIFFS. The Arduino IDE has it in its menu Tools, too.`
  : `${name}.begin() found no file system. A new board needs ${name}.begin(true) once: it formats the memory.`, nowhere ? '' : name]);
/** Does the sketch write LittleFS.begin(true)? Then the text of the system is only the first look at an empty memory. */
function formats(name, folder) {
  try { return readdirSync(folder, { recursive: true }).some(f => /\.(ino|cpp|h)$/.test(f) && new RegExp(`\\b${name}\\s*\\.\\s*begin\\s*\\(\\s*true\\b`).test(readFileSync(join(folder, f), 'utf8'))); } catch { return false; }
}
/** The crash is over. Over USB the last words can be cut off, but then comes the first line of the next start. */
const over = /^Reboot|^rst:0x/;
const interesting = /panic'ed|^Backtrace:|^Reboot|^rst:0x|assert failed|^abort\(\)|stack overflow in task|Debug exception|CORRUPT HEAP|task_wdt|mount failed|could not be found|^Detected in task|^MEPC|^ELF file|^[0-9a-f]{8}: 0x/;

/** What the first line means, or ''. */
export const reasonOf = line => { for (const [sign, say] of reasons) { const m = sign.exec(line); if (m) return say(...m.slice(1)); } return ''; };

/** The lines of the sketch in the answer of addr2line, the place of the crash first: [{ name, file, line }] */
export function places(answer, folder) {
  const same = p => p.replaceAll('\\', '/'), here = `${same(folder)}/`;
  return [...answer.matchAll(/(?:^0x\w+: |\(inlined by\) )(.+?) at (.+):(\d+)/gm)].filter(m => same(m[2]).startsWith(here)).map(m => ({ name: m[1], file: basename(same(m[2])), line: +m[3] }));
}

/** Reads what comes out of Serial, and gives hints. */
export class CrashReader {
  constructor({ firmware, rom = '', source, addr2line, hint }) { Object.assign(this, { firmware, rom, source, addr2line, hint, rest: '', reason: '', told: false, core: null, more: null, last: Promise.resolve() }); }
  read(text) {
    this.rest += text;
    if (!text.includes('\n')) { if (this.rest.length > 5000) this.rest = ''; return; }
    const lines = this.rest.split('\n');
    this.rest = lines.pop();
    for (const l of lines) if (interesting.test(l.trim())) this.line(l.trim());
  }
  line(l) {
    for (const [sign, text, name] of news) if (sign.test(l)) { if (!name || !formats(name, this.source)) this.hint(text); return; }
    if (this.core && (l.startsWith('ELF file') || over.test(l))) this.registers();
    if (over.test(l)) { const { reason } = this; if (reason && !this.told) this.after(() => this.tell('', reason)); this.reason = ''; this.told = false; return; }
    if (this.told) return;   // the place of the other processor core, and the end of the text
    if (l.startsWith('Backtrace:')) { const list = [...l.matchAll(/(0x\w{8}):0x\w+/g)].map(m => m[1]).slice(0, 40), { reason } = this; this.told = true; return this.after(() => this.trace(list, reason)); }
    if (l.startsWith('MEPC')) { const [pc, ra, sp] = [...l.matchAll(/0x(\w{8})/g)].map(m => parseInt(m[1], 16)); this.core = { pc, ra, sp, stack: new Map() }; return; }
    if (/^[0-9a-f]{8}: 0x/.test(l)) { const [at, ...words] = l.split(/:? /); words.forEach((w, i) => this.core?.stack.set(parseInt(at, 16) + 4 * i, +w)); return; }
    const reason = reasonOf(l);
    // The first line of a crash says it best, but the reason of a debug exception comes in the second one.
    if (reason && (!this.reason || this.reason.startsWith('The chip says'))) this.reason = reason;
  }
  /** One crash after the other, so that their messages keep their order. */
  after(job) { this.last = this.last.then(job).catch(() => {}); }
  tell(where, reason) { this.hint(`The sketch crashed${where}. ${reason || 'The Serial Monitor says more.'}`); }
  /** The end of the text of a RISC-V chip. */
  registers() {
    const { stack, ...core } = this.core, { reason, told } = this, more = this.more?.at === core.sp ? this.more : null;
    this.core = this.more = null; this.told = true;
    if (told) return;
    this.after(async () => {
      const list = await callers([`${this.firmware}.elf`, this.rom].filter(Boolean), { ...core, word: at => stack.get(at) ?? more?.words[(at - more.at) / 4] }).catch(() => []);
      return this.trace(list.map(a => `0x${a.toString(16)}`), reason);
    });
  }
  trace(addresses, reason) {
    if (!addresses.length || !this.addr2line) return this.tell('', reason);
    return new Promise(done => execFile(this.addr2line, ['-pfiaC', '-e', `${this.firmware}.elf`, ...addresses], { timeout: 20000, windowsHide: true }, (error, answer) => {
      const [first] = error ? [] : places(answer, this.source);
      this.tell(first ? ` in line ${first.line} of ${first.file}, in ${first.name.replace(/\(.*$/, '')}()` : '', reason);
      done();
    }));
  }
}
