// Real hardware mode: sensors where only the lengths of pulses count. They see every change of their line in the time of the chip, and
// answer with changes at exact times. The present way has the same sensors in runtime/src/devices, made for its own kind of time.
export const US = 240, MS = 240000;   // a microsecond and a millisecond of the chip

/** DHT22 and DHT11: the sketch pulls the line LOW for a moment and lets go. The sensor answers with 40 bits. A 0 is 26 microseconds HIGH, a 1 is 70. */
export class Dht {
  constructor(pin, wave, ...values) { Object.assign(this, { pin, wave, since: null }); this.set(...values); }
  set(celsius, humidity, old) { Object.assign(this, { celsius, humidity, old }); }
  line(t, low) {
    if (low) { this.since = t; return; }
    const time = this.since === null ? 0 : t - this.since, { pin, wave } = this;
    this.since = null;
    if (time < (this.old ? 17 : 0.8) * MS) return;   // the DHT22 needs at least 0.8 ms, the DHT11 18 ms
    const rh = Math.round(this.humidity * 10), c = Math.round(Math.abs(this.celsius) * 10);
    const bytes = this.old ? [Math.floor(rh / 10), 0, Math.floor(c / 10), c % 10] : [rh >> 8, rh & 255, c >> 8 | (this.celsius < 0 ? 0x80 : 0), c & 255];
    bytes.push(bytes.reduce((a, b) => a + b) & 255);
    let at = t + 30 * US;
    const pulse = (level, us) => { wave(pin, at, level); at += us * US; };
    pulse(0, 80); pulse(1, 80);
    for (const byte of bytes) for (let b = 7; b >= 0; b--) { pulse(0, 50); pulse(1, byte >> b & 1 ? 70 : 26); }
    pulse(0, 50); pulse(1, 0);
  }
}

/** HC-SR04: after a pulse of 10 microseconds on TRIG, ECHO is HIGH as long as the sound needs for the way there and back. */
export class Sonar {
  constructor(wave, echo, cm, say) { Object.assign(this, { wave, echo, cm, say, high: null, busy: 0 }); }
  trigger(t, level) {
    if (level) { this.high = t; return; }
    const time = this.high === null ? 0 : t - this.high;
    this.high = null;
    if (!time || t < this.busy || !this.echo) return;
    if (time < 9 * US) return this.say('H The HC-SR04 needs a pulse of at least 10 microseconds on TRIG.');
    // Sound needs 58.3 microseconds for one centimeter and back. When nothing comes back, the sensor gives up after 38 ms.
    const from = t + 460 * US, to = from + (this.cm < 2 || this.cm > 400 ? 38000 : Math.round(this.cm * 58.31)) * US;
    this.wave(this.echo, from, 1); this.wave(this.echo, to, 0);
    this.busy = to;
  }
}

const checksum = bytes => bytes.reduce((crc, v) => { for (let b = 0; b < 8; b++, v >>= 1) crc = (crc ^ v) & 1 ? crc >> 1 ^ 0x8c : crc >> 1; return crc; }, 0);
/** One DS18B20. Several can share one line, each one has its own number. */
class Thermometer {
  constructor(id) {
    this.rom = [0x28, ...Array.from({ length: 6 }, (_, i) => parseInt(id.slice(2 * i, 2 * i + 2), 16) || 0)]; this.rom.push(checksum(this.rom));
    this.pad = [0x50, 0x05, 0x4b, 0x46, 0x7f, 0xff, 0x0c, 0x10]; this.saved = [0x4b, 0x46, 0x7f];   // the first value after power on is 85 degrees
    this.state = 'quiet'; this.bit = this.step = this.in = this.ready = 0; this.out = [];
  }
  reset() { this.state = 'rom'; this.bit = this.in = 0; }
  send(bytes) { this.out = bytes; this.bit = 0; this.state = 'send'; }
  /** It sends one bit now. false: it holds the line LOW. */
  give(t) {
    if (this.state === 'search') { const one = !!(this.rom[this.bit >> 3] >> (this.bit & 7) & 1); return this.step++ ? !one : one; }
    if (this.state === 'send') { if (this.bit >= 8 * this.out.length) return true; const one = this.out[this.bit >> 3] >> (this.bit & 7) & 1; this.bit++; return !!one; }
    return t >= this.ready;
  }
  get gives() { return this.state === 'search' && this.step < 2 || this.state === 'send' || this.state === 'busy'; }
  take(one, t) {
    if (this.state === 'search' || this.state === 'match') {
      this.step = 0;
      if ((this.rom[this.bit >> 3] >> (this.bit & 7) & 1) !== +one) this.state = 'quiet'; else if (++this.bit === 64) { this.state = 'command'; this.bit = this.in = 0; }
      return;
    }
    if (!['rom', 'command', 'write'].includes(this.state)) return;
    this.in = this.in >> 1 | (one ? 0x80 : 0);
    if (++this.bit % 8) return;
    if (this.state === 'write') { this.pad[1 + this.bit / 8] = this.bit === 24 ? this.in & 0x60 | 0x1f : this.in; if (this.bit === 24) this.state = 'quiet'; return; }
    const command = this.in;
    this.bit = this.in = this.step = 0;
    if (this.state === 'rom') {
      if (command === 0xf0 || command === 0xec && this.alarm(t)) this.state = 'search';
      else if (command === 0x55) this.state = 'match';
      else if (command === 0xcc) this.state = 'command';
      else if (command === 0x33) this.send(this.rom);
      else this.state = 'quiet';
    } else if (command === 0x44) { this.state = 'busy'; this.ready = t + 93.75 * MS * 2 ** (this.pad[4] >> 5 & 3); this.measured = false; }
    else if (command === 0xbe) { this.measure(t); this.send([...this.pad, checksum(this.pad)]); }
    else if (command === 0x4e) this.state = 'write';
    else if (command === 0x48) { this.saved = this.pad.slice(2, 5); this.send([255]); }
    else if (command === 0xb8) { this.pad.splice(2, 3, ...this.saved); this.send([255]); }
    else if (command === 0xb4) this.send([255]);   // it has its own power wire
    else this.state = 'quiet';
  }
  /** The value appears when the time for the measurement is over. */
  measure(t) {
    if (this.measured !== false || t < this.ready) return;
    this.measured = true;
    const lost = 3 - (this.pad[4] >> 5 & 3), raw = Math.round(this.celsius * 16) >> lost << lost;
    this.pad[0] = raw & 255; this.pad[1] = raw >> 8 & 255;
  }
  alarm(t) { this.measure(t); const c = (this.pad[1] << 8 | this.pad[0]) << 16 >> 20; return c >= this.pad[2] << 24 >> 24 || c <= this.pad[3] << 24 >> 24; }
}
/** The 1-Wire line. The length of a LOW pulse tells everything: the reset pulse is long, a 0 is long, a 1 and a reading are short. */
export class OneWire {
  constructor(pin, wave) { Object.assign(this, { pin, wave, since: null, all: new Map() }); }
  set(list) { this.all = new Map(list.map(([id, celsius]) => { const s = this.all.get(id) || new Thermometer(id); s.celsius = +celsius; return [id, s]; })); }
  line(t, low) {
    const hold = (from, us) => { this.wave(this.pin, from, 0); this.wave(this.pin, from + us * US, 1); };
    if (low) {
      this.since = t; this.gave = false;
      // The start of a time slot. A sensor that sends a 0 holds the line LOW nearly until the end of the slot, as a real one may do.
      const givers = [...this.all.values()].filter(s => s.gives);
      if (givers.length && !givers.map(s => s.give(t)).every(Boolean)) hold(t, 58);
      this.givers = givers;
      return;
    }
    if (this.since === null) return;
    const time = (t - this.since) / US;
    this.since = null;
    if (time >= 400) { for (const s of this.all.values()) s.reset(); hold(t + 30 * US, 110); return; }
    for (const s of this.all.values()) if (!this.givers.includes(s)) s.take(time <= 40, t);
  }
}
