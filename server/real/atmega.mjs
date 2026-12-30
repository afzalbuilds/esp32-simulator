// Real hardware mode: the ATmega328P of the Arduino Uno R3 and the Nano. The work of its processor does avr8js by Uri Shaked (MIT license), in
// the folder avr8js, unmodified. Here is what the simulator needs in addition: timers that need less work of this computer, and a few
// places where the real chip does it in another way. The numbers of registers and bits are from the datasheet of the chip.
import { AVRADC, adcConfig, ADCMuxInputType } from './avr8js/peripherals/adc.js';
import { AVRClock, clockConfig } from './avr8js/peripherals/clock.js';
import { CPU } from './avr8js/cpu/cpu.js';
import { AVREEPROM } from './avr8js/peripherals/eeprom.js';
import { AVRIOPort, portBConfig, portCConfig, portDConfig } from './avr8js/peripherals/gpio.js';
import { avrInstruction } from './avr8js/cpu/instruction.js';
import { AVRSPI, spiConfig } from './avr8js/peripherals/spi.js';
import { AVRTimer, timer0Config, timer1Config, timer2Config } from './avr8js/peripherals/timer.js';
import { AVRTWI, twiConfig } from './avr8js/peripherals/twi.js';
import { AVRUSART, usart0Config } from './avr8js/peripherals/usart.js';
import { AVRWatchdog, watchdogConfig } from './avr8js/peripherals/watchdog.js';

export const HERTZ = 16e6, FLASH = 32768, RAM = 2048, EEPROM = 1024;
const SMCR = 0x53, SLEEP = 0x9588, LOST = 0xf0, BOOTLOADER = 0x7e00;   // LOST: an address without a register. The code at the place of the bootloader writes to it
const RXC = 0x80, TXC = 0x40, UDRE = 0x20, RXEN = 0x10, TXEN = 0x08;
const PHASE = [1, 4];   // the two ways of a timer that count up and down

/** The program as the compiler writes it: lines of numbers (Intel HEX). */
export function readHex(text) {
  const flash = new Uint8Array(FLASH).fill(0xff);
  for (const l of text.split('\n')) if (l.slice(7, 9) === '00') flash.set(Buffer.from(l.slice(9, 9 + 2 * parseInt(l.slice(1, 3), 16)), 'hex'), parseInt(l.slice(3, 7), 16));
  return flash;
}

/** avr8js looks at every timer at every one of its steps. This one looks only when something happens: the counter comes to a value for a comparison, to its top or to 0. */
export class Timer extends AVRTimer {
  constructor(cpu, config) {
    super(cpu, config);
    this.count.timer = this;
    const { OCRA, OCRB, TCNT, TCCRA, TCCRB, ICR } = config;
    for (const register of [OCRA, OCRB, TCNT, TCCRA, TCCRB, ICR].filter(Boolean)) {
      const old = cpu.writeHooks[register];
      cpu.writeHooks[register] = (value, before, at, mask) => {
        if (this.runs) this.count(false);   // the counter as it is now, with the old settings
        const done = old(value, before, at, mask);
        if (this.runs) cpu.updateClockEvent(this.count, this.lastCycle + this.divider - cpu.cycles);
        return done;
      };
    }
  }
  get runs() { return this.divider && !this.updateDivider && !this.tcntUpdated; }
  /** The next step comes after so many cycles. When does the next one come where something happens? */
  wait(cycles) { return this.runs && cycles > 1 ? cycles + (this.steps() - 1) * this.divider : cycles; }
  steps() {
    const { tcnt, TOP, ocrA, ocrB } = this;
    const down = PHASE.includes(this.timerMode) && !this.countingUp;
    if (!TOP || (down ? tcnt <= 0 : tcnt >= TOP)) return 1;   // at the top or at 0, the next step is the turn
    const way = value => { const n = down ? tcnt - value : value - tcnt; return n > 0 ? n : Infinity; };
    return Math.min(way(down ? 0 : TOP), way(ocrA), way(ocrB));
  }
  /** The clock of the timers stands still in a deep sleep. */
  freeze() { if (this.runs) { this.count(false); this.cpu.clearClockEvent(this.count); this.frozen = true; } }
  melt() { if (this.frozen) { this.frozen = false; this.lastCycle = this.cpu.cycles; this.cpu.addClockEvent(this.count, this.divider); } }
}
class Processor extends CPU { addClockEvent(f, cycles) { return super.addClockEvent(f, f.timer ? f.timer.wait(cycles) : cycles); } }

/** The serial port. In avr8js a write to one of its control registers clears marks that stay on the real chip: then a second Serial.begin() stops the output, and a byte that arrives while the sketch prints is lost. */
class Port extends AVRUSART {
  constructor(cpu, config) {
    super(cpu, config, HERTZ);
    const { UCSRA, UCSRB } = config, a = cpu.writeHooks[UCSRA], b = cpu.writeHooks[UCSRB];
    cpu.writeHooks[UCSRA] = (value, before) => { a(value, before); cpu.data[UCSRA] |= before & (RXC | UDRE | (value & TXC ? 0 : TXC)); return true; };
    cpu.writeHooks[UCSRB] = (value, before) => { const waits = cpu.data[UCSRA] & RXC; b(value, before); if (waits && value & before & RXEN) cpu.setInterruptFlag(this.RXC); return true; };
  }
}

/**
 * One chip from its start to its next start. After a restart there is a new one.
 * program: 32 KB of flash. eeprom: 1 KB, saved(address): the sketch wrote there. ram: what was in the memory before a restart.
 * on: what happens outside. pin(n, out, level, pull), before(): it reads pins now, volts(channel): the voltage at an analog pin, spi(byte), i2c: { find, write, read, count },
 *     sent(byte, speed): a byte leaves the serial port, usesPort(): the pins of the serial port are taken or free now, restart(why), hint(words)
 */
export function makeAtmega({ program, eeprom, saved, ram, on }) {
  const words = new Uint16Array(program.buffer.slice(0)), cpu = new Processor(words, RAM), sleeps = words.includes(SLEEP);
  if (ram) cpu.data.set(ram, 0x100);
  // The start program (bootloader) is not here. When the sketch runs into its place, it lost its way, and the board starts again. sts LOST, r1; jmp 0
  words.set([0x9210, LOST, 0x940c, 0], BOOTLOADER / 2);
  let asleep = null, over = '';
  const end = why => { over ||= why; };
  cpu.writeHooks[LOST] = () => { end('lost'); return true; };
  cpu.reset = () => end('watchdog');

  // ---------- pins ----------
  const places = [[portBConfig, 8], [portCConfig, 14], [portDConfig, 0]], ports = places.map(([config]) => new AVRIOPort(cpu, config)), states = Array(20).fill(2), placeOf = n => n < 8 ? 2 : n < 14 ? 0 : 1;
  /** The serial port takes pin 0 and pin 1 away from the sketch. An output of it is HIGH when nothing is sent. */
  const show = n => {
    const place = placeOf(n), control = n < 2 ? cpu.data[usart0Config.UCSRB] : 0;
    let state = ports[place].pinState(n - places[place][1]);   // 0 LOW, 1 HIGH, 2 input, 3 input with a pull-up resistor
    if (n === 1 && control & TXEN) state = 1; else if (n === 0 && control & RXEN) state = state === 1 || state === 3 ? 3 : 2;
    if (states[n] === state) return;
    states[n] = state;
    on.pin(n, state < 2, state & 1 ? 1 : 0, state === 3);
  };
  for (const [i, [config, first]] of places.entries()) {
    let directions = 0;
    ports[i].addListener((now, before) => {
      const next = cpu.data[config.DDR];
      let bits = (now ^ before | next ^ directions) & (i === 2 ? 0xff : 0x3f);
      directions = next;
      for (let n = first; bits; n++, bits >>= 1) if (bits & 1) show(n);
    });
    const read = cpu.readHooks[config.PIN];
    cpu.readHooks[config.PIN] = at => { on.before(); return read ? read(at) : cpu.data[at]; };
  }

  // ---------- timers, watchdog, memory ----------
  const timers = [timer0Config, timer1Config, timer2Config].map(config => new Timer(cpu, config)), clock = new AVRClock(cpu, HERTZ, clockConfig);
  new AVRWatchdog(cpu, watchdogConfig, clock);
  const divide = cpu.writeHooks[clockConfig.CLKPR];
  cpu.writeHooks[clockConfig.CLKPR] = (...a) => { const r = divide(...a); if (clock.prescaler !== 1) on.hint('The sketch makes the clock of the chip slower (CLKPR). The simulator does not do that: the chip goes on with 16 MHz.'); return r; };
  new AVREEPROM(cpu, { readMemory: at => eeprom[at & EEPROM - 1], writeMemory: (at, value) => { eeprom[at & EEPROM - 1] &= value; saved(at & EEPROM - 1); }, eraseMemory: at => { eeprom[at & EEPROM - 1] = 0xff; saved(at & EEPROM - 1); } });
  /** The timer 1 can keep its value in the moment when pin 8 changes (input capture). avr8js does not have this. */
  let last = 0;
  const capture = level => {
    if (level === last) return;
    last = level;
    const rising = cpu.data[timer1Config.TCCRB] & 0x40, timer = timers[1];
    if (!rising !== !level || !timer.runs) return;
    timer.count(false);
    cpu.data[timer1Config.ICR] = timer.tcnt & 255; cpu.data[timer1Config.ICR + 1] = timer.tcnt >> 8;
    cpu.setInterruptFlag({ address: timer1Config.captureInterrupt, flagRegister: timer1Config.TIFR, flagMask: 0x20, enableRegister: timer1Config.TIMSK, enableMask: 0x20 });
  };

  // ---------- analog pins ----------
  const adc = new AVRADC(cpu, adcConfig);
  adc.onADCRead = ({ type, channel, voltage }) => {
    if (adc.referenceVoltageType === adcConfig.adcReferences[0]) on.hint('The sketch uses analogReference(EXTERNAL). The simulator has no wire for the pin AREF, so it counts with 5 V there.');
    const volts = type === ADCMuxInputType.SingleEnded ? on.volts(channel) : type === ADCMuxInputType.Temperature ? 0.314 : voltage, value = Math.min(Math.max(Math.floor(volts / adc.referenceVoltage * 1024), 0), 1023);
    cpu.addClockEvent(() => adc.completeADCRead(value), adc.sampleCycles);
  };

  // ---------- buses ----------
  const spi = new AVRSPI(cpu, spiConfig, HERTZ), turn = v => { let r = 0; for (let b = 0; b < 8; b++) r |= (v >> b & 1) << 7 - b; return r; };
  spi.onByte = value => {
    if (!spi.isMaster) return;   // as an SPI slave it would wait for another chip
    const last = spi.dataOrder === 'lsbFirst', back = on.spi(last ? turn(value) : value);
    cpu.addClockEvent(() => spi.completeTransfer(last ? turn(back) : back), spi.transferCycles);
  };
  const twi = new AVRTWI(cpu, twiConfig, HERTZ), bits = (n, done) => cpu.addClockEvent(done, n * HERTZ / twi.sclFrequency);
  let to = -1, data = null, reply = [];
  const sent = () => { if (data?.length) on.i2c.write(twi.sclFrequency, to, data); data = null; };
  twi.eventHandler = {
    start() { sent(); bits(1, () => twi.completeStart()); },
    stop() { sent(); bits(1, () => { twi.completeStop(); cpu.clearInterrupt(twi.TWI); }); },   // the end of a message is no interrupt
    connectToSlave(address, writes) {
      const found = on.i2c.find(twi.sclFrequency, to = address);
      if (writes) data = []; else reply = found ? [...on.i2c.read(twi.sclFrequency, address, on.i2c.count(cpu.data))] : [];
      bits(9, () => twi.completeConnect(found));
    },
    writeByte(value) { data?.push(value); bits(9, () => twi.completeWrite(true)); },
    readByte() { const value = reply.shift() ?? 0xff; bits(9, () => twi.completeRead(value)); }
  };
  cpu.writeHooks[twiConfig.TWDR] = () => { if (twi.busy) cpu.data[twiConfig.TWCR] |= 8; else cpu.data[twiConfig.TWCR] &= ~8; return twi.busy; };   // while a byte is on its way, the register does not take another one, and says so (TWWC)

  // ---------- serial port ----------
  const usart = new Port(cpu, usart0Config), waiting = [], type = () => { while (waiting.length && !usart.rxBusy) { if (usart.rxEnable) usart.writeByte(waiting[0]); waiting.shift(); } };
  usart.onByteTransmit = byte => { if (usart.txEnable) on.sent(byte, usart.baudRate); };
  usart.onRxComplete = () => cpu.addClockEvent(type, 1);
  usart.onConfigurationChange = () => { show(0); show(1); };

  // ---------- the processor ----------
  /** The chip sleeps until an interrupt comes. In the deeper ways of sleep its timers stand still, so millis() does too. */
  function doze(until) {
    for (;;) {
      const pc = cpu.pc, next = cpu.nextClockEvent;
      if (cpu.nextInterrupt < 0 || !cpu.interruptsEnabled) {
        if (!next || next.cycles > until) { cpu.cycles = until; return; }
        cpu.cycles = Math.max(cpu.cycles, next.cycles);
      } else if (next && next.cycles <= cpu.cycles) cpu.cycles = next.cycles;
      cpu.tick();
      if (over) return;
      if (cpu.pc !== pc) { if (asleep.deep) for (const t of timers) t.melt(); asleep = null; return; }
    }
  }
  return {
    cpu, timers,
    get over() { return over; },
    /** The level at a pin, from outside. */
    input(n, level) { if (n > 19) return; const place = placeOf(n); ports[place].setPin(n - places[place][1], !!level); if (n === 8) capture(level); },
    hear(bytes) { waiting.push(...bytes); type(); },
    /** Works until this cycle. The last instruction can end a little later. */
    run(until) {
      while (cpu.cycles < until && !over) {
        if (asleep) { doze(until); continue; }
        const rest = sleeps && words[cpu.pc] === SLEEP && cpu.data[SMCR] & 1;
        avrInstruction(cpu);
        if (rest) { asleep = { deep: (cpu.data[SMCR] >> 1 & 7) > 1 }; if (asleep.deep) for (const t of timers) t.freeze(); continue; }
        const next = cpu.nextClockEvent;
        if (cpu.nextInterrupt >= 0 || next !== null && next.cycles <= cpu.cycles) cpu.tick();
      }
      if (cpu.pc >= FLASH / 2) cpu.pc &= FLASH / 2 - 1;
    }
  };
}
