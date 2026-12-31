// Real hardware mode: the simulated board has a port, like a real board on its USB cable. Its address is rfc2217://127.0.0.1:8090, or one of
// the next numbers. An upload program that knows such addresses writes a real firmware into the flash memory, and a serial monitor can read there.
// docs/UPLOAD.md says which programs can do it.
//
// On an ESP32, the program in the ROM of the emulated chip takes the upload, as on a real board. The other boards have no such program here, so
// this file takes the whole sketch from ../ide/program.mjs and gives it to the board. Then DTR and RTS do nothing.
//
// An upload runs a program on the board, so nobody else may reach the port. It is open only inside of this computer. A web page can also
// send something to such an address, but it always begins with letters. A program that knows RFC 2217 begins with 255. All others get no answer.
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { ANSWER, BAUD, BITS, BOARD, CONTROL, DTR_OFF, DTR_ON, Line, order, PARITY, PROGRAM, PURGE, RTS_OFF, RTS_ON, SIGNATURE, speed, STOP_BITS } from '../ide/line.mjs';
import { tell, tellGone } from './platform.mjs';

const range = (process.env.SIMULATOR_PORTS || '8090-8099').split('-').map(Number);   // only 0: any free one
const WAITS = 'waiting for download', FULL = 4 << 20, MOST = [6 << 20, 64 << 20];   // what the chip says when it waits for an upload. FULL: so many bytes wait for a program that does not read. More get lost, as on a real board. MOST: so many bytes can a program have, and its .elf file
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
/** At the wrong speed, a real port gives other signs, and not all of them. */
const nonsense = bytes => Buffer.from(bytes.filter((_, i) => i % 3 === 0).map(b => b << 1 | 0x81));

export class Port {
  /**
   * board: { kind(), load(files), name(), off(), start(upload), write(bytes), speed(), cover(), changed() }. name(): the project. off(): the chip has no power.
   * start(): it starts again, and with "upload" it waits for a new program. write(): bytes for its serial port. speed(): how fast the sketch
   * sends, or 0. cover(): a stream that puts stars in place of the keys. changed(): the page has to show something else.
   * kind(): what the board package calls this board, see portName() in parts/boards. load([program, elf]): only for a board without a boot loader. It gets this program and starts it.
   */
  constructor(board) { Object.assign(this, { board, number: 0, socket: null, line: null, baud: 115200, dtr: false, rts: false, off: false, upload: '', by: null, heard: '', todo: [], working: false, changes: 0, coming: null }); }
  get address() { return `rfc2217://127.0.0.1:${this.number}`; }

  async open([first, last = first] = range) {
    for (let number = first; number <= last; number++) {
      const server = createServer({ noDelay: true, keepAlive: true }, s => this.visitor(s));
      try { await new Promise((ok, no) => { server.once('error', no); server.listen(number, '127.0.0.1', ok); }); } catch (e) { if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e; continue; }
      Object.assign(this, { server, number: server.address().port });
      this.tell();
      return this;
    }
    throw new Error(`All addresses for the port of a board (port ${first} to ${last}) are in use. Close other simulator windows.`);
  }
  /** For the Arduino IDE: the address, the kind of board, and the project. */
  tell() { tell(this.number, { address: this.address, name: this.board.name(), board: this.board.kind() }); }
  /** Another board is at the port now. */
  other() { this.interrupt(); this.off = false; this.drop(); this.tell(); }
  close() { this.closed = true; tellGone(this.number); this.server?.close(); this.drop(); }
  /** The program loses the port, as when somebody pulls the cable. */
  drop() { this.socket?.destroy(); }

  visitor(socket) {
    const late = setTimeout(() => socket.destroy(), 5000);
    socket.on('error', () => {});
    socket.once('data', start => {
      clearTimeout(late);
      if (start[0] !== 255 || this.socket || this.closed) return socket.destroy();   // a real port is only for one program at a time, too
      Object.assign(this, { socket, baud: 115200, todo: [] });
      this.line = new Line(b => this.send(b), { data: d => { d = Buffer.from(d); if (this.upload && d[0] === 0xc0) this.by = socket; this.plan(() => this.coming ? this.collect(d) : this.board.write(this.wrong ? nonsense(d) : d)); }, order: (number, text) => this.plan(() => this.order(number, text)) });
      socket.on('data', d => this.line.hear(d));
      this.line.hear(start);
      this.board.changed();
    });
    socket.on('close', () => { clearTimeout(late); if (this.socket === socket) this.left(); });
  }
  /** The program has gone. Then nobody holds the two lines any more. */
  left() {
    if (this.coming) Object.assign(this, { coming: null, upload: '' });   // half of a program: the old one goes on
    Object.assign(this, { socket: null, line: null, todo: [], dtr: false, rts: false });
    if (!this.closed) this.wires().catch(() => {});
    this.board.changed();
  }
  /** Everything happens in the order in which it came. After a start of the chip, the rest waits until it can hear. A program that has gone leaves no work, and the next one begins with an empty list. */
  async plan(work) {
    this.todo.push(work);
    if (this.working) return;
    this.working = true;
    while (this.todo.length) try { await this.todo.shift()(); } catch { this.drop(); }
    this.working = false;
  }
  /** Does the program listen with another speed than the sketch? In an upload, the chip finds out the speed by itself. */
  get wrong() { const speed = this.board.speed(); return !this.upload && !!speed && speed !== this.baud; }
  send(bytes) { if (this.socket?.writable && this.socket.writableLength < FULL) this.socket.write(bytes); }

  /** An order for the port. The answer says what counts now. A number that the port cannot do gets the old number as its answer. */
  async order(number, text) {
    const { socket } = this, answer = (...bytes) => { if (this.socket === socket) this.send(order(number + ANSWER, ...bytes)); };
    if (number === SIGNATURE) { if (!text.length) answer(...Buffer.from(`Tuts Simulator: ${this.board.name()}`)); }
    else if (number === BAUD) { if (text.length === 4 && text.readUInt32BE()) this.baud = text.readUInt32BE(); answer(...speed(this.baud)); }
    else if (number === BITS) answer(8);
    else if (number === PARITY || number === STOP_BITS) answer(1);   // no parity, one stop bit
    else if (number === PURGE) answer(...text);
    else if (number === BOARD) answer(...Buffer.from(this.board.kind()));
    else if (number === PROGRAM) answer(...Buffer.from(await this.program(text.toString()).catch(e => e.message)));
    else if (number === CONTROL) {
      const [value] = text;
      if (value === DTR_ON || value === DTR_OFF) this.dtr = value === DTR_ON;
      if (value === RTS_ON || value === RTS_OFF) this.rts = value === RTS_ON;
      await this.wires();
      answer(value === 7 ? 8 + !this.dtr : value === 10 ? 11 + !this.rts : [0, 2, 3].includes(value) ? 1 : value === 4 ? 6 : [13, 15, 16].includes(value) ? 14 : value);   // 7 and 10 ask for a line. The others: there is no flow control, and BREAK has no effect
    }
  }
  /**
   * DTR and RTS go to the pins EN and GPIO 0, over the two transistors of a DevKit: only RTS makes EN LOW, only DTR makes GPIO 0 LOW, and both
   * together do nothing. EN LOW switches the chip off. When it starts and GPIO 0 is LOW, it waits for an upload. Upload programs begin with RTS,
   * then both, then only DTR. On the board this is quick enough, because a capacitor holds EN down for a moment. Here we wait for the last step.
   */
  async wires() {
    if (this.board.load) return;
    const now = ++this.changes, low = this.rts && !this.dtr, boot = this.dtr && !this.rts;
    if (low) { if (!this.off && this.upload !== 'starts') this.stop(); this.off = true; }
    else if (this.off && !boot && this.dtr) sleep(500).then(() => { if (now === this.changes) return this.begin(false); }).catch(() => this.drop());
    else if (this.off) await this.begin(boot);
  }
  /** A whole program comes, see ../ide/program.mjs. First its sizes, at the end no text. Returns what is wrong, or "". */
  async program(text) {
    const { board } = this;
    if (!board.load) return 'This board takes an upload in another way.';
    if (text) {
      const { board: wanted, sizes, sha256 } = JSON.parse(text);
      if (wanted !== board.kind()) return `This sketch was built for the board "${wanted}", but the simulator shows the board "${board.kind()}" at this port.`;
      if (sizes?.length !== MOST.length || !sizes.every((n, i) => Number.isInteger(n) && n > 0 && n <= MOST[i])) return 'The program is too big for this board.';
      Object.assign(this, { coming: { sizes, sha256, data: [], got: 0 }, upload: 'runs', by: this.socket }); board.changed();
      return '';
    }
    const { coming } = this;
    Object.assign(this, { coming: null, upload: '' }); board.changed();
    const data = Buffer.concat(coming?.data || []), sum = createHash('sha256').update(data).digest('hex');
    if (sum !== coming?.sha256) return 'The program did not come completely. Please upload it again.';
    await board.load([data.subarray(0, coming.sizes[0]), data.subarray(coming.sizes[0])]);
    return '';
  }
  collect(bytes) { const { coming } = this; if ((coming.got += bytes.length) > coming.sizes[0] + coming.sizes[1]) this.drop(); else coming.data.push(bytes); }
  stop() { this.upload = ''; this.board.off(); }
  async begin(upload) {
    this.off = false;
    if (upload && this.upload === 'starts') return this.ready;   // the program was impatient: the chip is on its way
    this.upload = upload ? 'starts' : ''; this.by = this.socket; this.heard = '';
    const ready = this.ready = new Promise(ok => { this.listens = ok; });
    await this.board.start(upload);
    if (upload) await Promise.race([ready, sleep(2500)]);   // the programs wait three seconds for an answer
  }

  /** The board starts, also when somebody has pressed a button in the page. From now on, the keys can be other ones. */
  started() { this.cover = null; }
  /** The chip says something. Returns what is for the page: everything that is not part of an upload. */
  hear(bytes) {
    if (this.coming) return null;
    let show = bytes;
    if (this.upload === 'runs') show = null;
    else if (this.upload) {
      this.heard += bytes.toString('latin1');
      if (this.heard.includes(WAITS)) { this.upload = 'runs'; this.listens(); this.board.changed(); }
    }
    if (this.upload || this.wrong) this.line?.write(this.upload ? bytes : nonsense(bytes));
    else {   // as in the page, nobody sees the keys of the user here. An upload has to be exact, so there they stay
      if (!this.cover) (this.cover = this.board.cover())?.on('data', b => this.line?.write(b));
      this.cover?.write(bytes);
    }
    return show;
  }
  /** Somebody pressed Start, Stop or EN in the page. A program that is in the middle of an upload has to know that it is over. */
  interrupt() { if (!this.upload) return; this.upload = ''; this.off = false; this.drop(); }
  /** upload: "runs", or "waits": the program that began it has gone. A serial monitor that comes then does not change that. An upload program that takes over begins with 0xC0, the sign for a new message to the chip. */
  get state() { return { address: this.address, used: !!this.socket, upload: !this.upload ? '' : this.socket && this.by === this.socket ? 'runs' : 'waits' }; }
}
