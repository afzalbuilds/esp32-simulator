// Real hardware mode: when something goes wrong, an ESP32 writes a text for experts into the Serial Monitor, for example
// "Guru Meditation Error". It stays there, as on a real board. Here the page gets the same news in simple words, with the line of
// the sketch. The numbers after "Backtrace:" are places in the firmware, and a tool of the compiler knows their lines.
import { execFile } from 'node:child_process';
import { basename } from 'node:path';

const task = name => name === 'loopTask' ? 'loop()' : `the task "${name}"`;
const fullStack = name => `The stack of ${task(name)} is full. Usual reasons: a function that calls itself again and again, or local variables that are too big.`;
const memory = 'It used memory that it does not own. Usual reasons: an array index that is too big, or a pointer that is still empty.';
const borders = 'It wrote over the end of its memory, or it gave memory back two times. Look at malloc(), free(), new, delete and at arrays that are too small.';

/** The first sentences that a crash can begin with, and what they mean. */
const reasons = [
  [/Stack canary watchpoint triggered \((.+?)\)/, name => fullStack(name)],
  [/A stack overflow in task (.+?) has been detected/, name => fullStack(name)],
  [/Debug exception reason: BREAK instr/, () => 'Its memory was damaged before. The most usual reason: the stack is full, because a function calls itself again and again, or because local variables are too big.'],
  [/panic'ed \(IntegerDivideByZero\)/, () => 'It divided by zero.'],
  [/panic'ed \((?:Load|Store)\w+\)/, () => memory],
  [/panic'ed \((?:InstrFetchProhibited|IllegalInstruction|InstrFetchError)\)/, () => 'It went to a place where no program is. Usual reasons: a function without its return line, or a pointer to a function that is still empty.'],
  [/panic'ed \(Interrupt wdt timeout/, () => 'Interrupts were off for too long. Usual reasons: a function for an interrupt that needs too much time, or noInterrupts() without interrupts().'],
  [/panic'ed \(Cache disabled/, () => 'A function for an interrupt ran at a moment when the flash memory was busy. Write IRAM_ATTR in front of its name.'],
  [/^CORRUPT HEAP/, () => borders],
  [/^assert failed: (?:multi_heap|tlsf|block_|remove_free|insert_free)/, () => borders],
  [/^assert failed: (?:xQueue|xTaskPriorityInherit|vQueue)/, () => 'It used a queue or a semaphore that does not exist. Create it before the first use, and look if there was enough memory for it.'],
  [/^assert failed: (\S+) \S+ \((.*)\)$/, (name, text) => `The system found a mistake in ${name}(): ${text}`],
  [/task_wdt: Task watchdog got triggered/, () => 'A task worked for 5 seconds without a pause. Write delay(1) into its loop.'],
  [/^abort\(\) was called/, () => 'It stopped itself with abort(). Look at the lines before this one in the Serial Monitor.'],
  [/panic'ed \((.+?)\)/, name => `The chip says: ${name}.`]
];
/** Other texts of the system that need an answer. */
const news = [
  [/SPIFFS: mount failed/, 'SPIFFS'], [/esp_littlefs: mount failed/, 'LittleFS']
].map(([sign, name]) => [sign, `${name}.begin() found no file system. A new board needs ${name}.begin(true) once: it formats the memory.`]);
const interesting = /panic'ed|^Backtrace:|^Rebooting|assert failed|^abort\(\)|stack overflow in task|Debug exception|CORRUPT HEAP|task_wdt|mount failed/;

/** What the first line means, or ''. */
export const reasonOf = line => { for (const [sign, say] of reasons) { const m = sign.exec(line); if (m) return say(...m.slice(1)); } return ''; };

/** The lines of the sketch in the answer of addr2line, the place of the crash first: [{ name, file, line }] */
export function places(answer, folder) {
  const same = p => p.replaceAll('\\', '/'), here = `${same(folder)}/`;
  return [...answer.matchAll(/(?:^0x\w+: |\(inlined by\) )(.+?) at (.+):(\d+)/gm)].filter(m => same(m[2]).startsWith(here)).map(m => ({ name: m[1], file: basename(same(m[2])), line: +m[3] }));
}

/** Reads what comes out of Serial, and gives hints. */
export class CrashReader {
  constructor({ firmware, source, addr2line, hint }) { Object.assign(this, { firmware, source, addr2line, hint, rest: '', reason: '', told: false }); }
  read(text) {
    this.rest += text;
    if (!text.includes('\n')) { if (this.rest.length > 5000) this.rest = ''; return; }
    const lines = this.rest.split('\n');
    this.rest = lines.pop();
    for (const l of lines) if (interesting.test(l.trim())) this.line(l.trim());
  }
  line(l) {
    for (const [sign, text] of news) if (sign.test(l)) return this.hint(text);
    if (l.startsWith('Rebooting')) { if (this.reason && !this.told) this.tell('', this.reason); this.reason = ''; this.told = false; return; }
    if (this.told) return;   // the place of the other processor core, and the end of the text
    if (l.startsWith('Backtrace:')) return this.trace(l);
    const reason = reasonOf(l);
    // The first line of a crash says it best, but the reason of a debug exception comes in the second one.
    if (reason && (!this.reason || this.reason.startsWith('The chip says'))) this.reason = reason;
  }
  tell(where, reason) { this.hint(`The sketch crashed${where}. ${reason || 'The Serial Monitor says more.'}`); }
  trace(l) {
    const addresses = [...l.matchAll(/(0x\w{8}):0x\w+/g)].map(m => m[1]).slice(0, 40), reason = this.reason;
    this.told = true;
    if (!addresses.length || !this.addr2line) return this.tell('', reason);
    execFile(this.addr2line, ['-pfiaC', '-e', `${this.firmware}.elf`, ...addresses], { timeout: 20000, windowsHide: true }, (error, answer) => {
      const [first] = error ? [] : places(answer, this.source);
      this.tell(first ? ` in line ${first.line} of ${first.file}, in ${first.name.replace(/\(.*$/, '')}()` : '', reason);
    });
  }
}
