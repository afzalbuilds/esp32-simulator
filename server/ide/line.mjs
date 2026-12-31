// A serial port over a connection inside of this computer: the bytes, the speed, and the two lines DTR and RTS. The rules are in RFC 2217,
// https://www.rfc-editor.org/rfc/rfc2217, and this file was written from there. Upload programs such as esptool know them, too.
// Both ends use this file: the simulator (server/real/port.mjs), and the programs for the Arduino IDE beside this file.
import { connect } from 'node:net';

const IAC = 255, DONT = 254, DO = 253, WONT = 252, WILL = 251, SB = 250, SE = 240;   // 255 begins a command. Between SB and SE is an order with a text
export const BINARY = 0, ECHO = 1, NO_GO_AHEAD = 3, COM_PORT = 44;                    // the options. 44 is the serial port
/** The orders for the serial port. The answer has the same number plus 100. */
export const SIGNATURE = 0, BAUD = 1, BITS = 2, PARITY = 3, STOP_BITS = 4, CONTROL = 5, PURGE = 12, ANSWER = 100;
/** Two orders of our own. RFC 2217 does not use their numbers. BOARD: which board is it? PROGRAM: a whole program for a board without an emulated boot loader, see program.mjs. */
export const BOARD = 64, PROGRAM = 65;
export const DTR_ON = 8, DTR_OFF = 9, RTS_ON = 11, RTS_OFF = 12;                      // for CONTROL

/** 255 has a meaning on the line. As data, it comes two times. */
export function doubled(data) {
  let from = data.indexOf(IAC);
  if (from < 0) return data;
  const out = [];
  let start = 0;
  for (; from >= 0; from = data.indexOf(IAC, from + 1)) { out.push(data.subarray(start, from + 1), Buffer.from([IAC])); start = from + 1; }
  return Buffer.concat([...out, data.subarray(start)]);
}
export const order = (number, ...text) => Buffer.concat([Buffer.from([IAC, SB, COM_PORT, number]), doubled(Buffer.from(text)), Buffer.from([IAC, SE])]);
export const speed = baud => [baud >>> 24, baud >>> 16 & 255, baud >>> 8 & 255, baud & 255];

/** One end of the line. on: { data(bytes), order(number, text) }, in the order in which they came. send(bytes) writes to the other end. */
export class Line {
  constructor(send, on) { Object.assign(this, { send, on, state: 'data', verb: 0, text: [], agreed: new Set() }); }
  say(verb, option) { const key = `${verb} ${option}`; if (this.agreed.has(key)) return; this.agreed.add(key); this.send(Buffer.from([IAC, verb, option])); }   // once, or two ends would thank each other forever
  write(data) { this.send(doubled(data)); }
  /** The other end asks for an option, or says that it uses one. */
  option(verb, option) {
    const known = [BINARY, ECHO, NO_GO_AHEAD, COM_PORT].includes(option);
    if (verb === WILL) this.say(known ? DO : DONT, option);
    if (verb === DO) this.say(known ? WILL : WONT, option);
  }
  hear(bytes) {
    let from = 0;
    const hand = to => { if (to > from) this.on.data(bytes.subarray(from, to)); };
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if (this.state === 'data') { if (b === IAC) { hand(i); this.state = 'command'; } continue; }
      from = i + 1;
      if (this.state === 'command') {
        this.state = b >= WILL && b < IAC ? 'option' : b === SB ? 'order' : 'data';
        if (b === IAC) from = i;   // the second 255: this one is data
        this.verb = b; this.text = [];
      } else if (this.state === 'option') { this.state = 'data'; this.option(this.verb, b); }
      else if (this.state === 'order' && b === IAC) this.state = 'order end';
      else if (this.state === 'order end' && b === SE) { this.state = 'data'; if (this.text[0] === COM_PORT) this.on.order(this.text[1], Buffer.from(this.text.slice(2))); }
      else { this.state = 'order'; if (this.text.length < 4096) this.text.push(b); }
    }
    if (this.state === 'data') hand(bytes.length);
  }
}

/** The end of a program that uses the port. data(bytes) hears the board. */
export class Client {
  static async open(address, { baud = 115200, signature = '', data = () => {}, closed = () => {} } = {}) {
    const { hostname, port } = new URL(address.replace(/^rfc2217:/, 'http:')), c = new Client();
    Object.assign(c, { waiting: [], gone: false });
    c.socket = connect(+port, hostname);
    c.socket.setNoDelay(true);
    c.line = new Line(b => c.socket.write(b), { data, order: (number, text) => { const i = c.waiting.findIndex(w => w.number + ANSWER === number); if (i >= 0) c.waiting.splice(i, 1)[0].done(text); } });
    c.socket.on('data', d => c.line.hear(d));
    await new Promise((ok, no) => { c.socket.once('connect', ok); c.socket.once('error', no); });
    c.socket.on('error', () => {});
    c.socket.on('close', () => { c.gone = true; for (const w of c.waiting.splice(0)) w.failed(new Error('The port was closed.')); closed(); });
    for (const o of [COM_PORT, BINARY, NO_GO_AHEAD]) { c.line.say(WILL, o); c.line.say(DO, o); }
    if (signature) await c.ask(SIGNATURE, ...Buffer.from(signature));
    await c.baud(baud);
    return c;
  }
  /** Sends an order, and waits until the other end has done it. */
  ask(number, ...text) { return this.wait(number, 10000, ...text); }
  /** The same with another patience, in milliseconds. */
  wait(number, patience, ...text) {
    if (this.gone) return Promise.reject(new Error('The port was closed.'));
    return new Promise((done, failed) => {
      const timer = setTimeout(() => failed(new Error('The port gives no answer. Another program uses it, or the simulator is not running.')), patience), end = f => v => { clearTimeout(timer); f(v); };
      this.waiting.push({ number, done: end(done), failed: end(failed) });
      this.socket.write(order(number, ...text));
    });
  }
  baud(n) { return this.ask(BAUD, ...speed(n)); }
  control(value) { return this.ask(CONTROL, value); }
  write(data) { this.line.write(data); }
  close() { this.socket.end(); return new Promise(ok => this.gone ? ok() : this.socket.once('close', ok)); }
}
