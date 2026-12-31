// The wireless chip of the Raspberry Pi Pico W and Pico 2 W, as far as Wi-Fi goes. We do not have this chip, and not its program. The sketch has a driver for it,
// and the lowest functions of that driver talk to the chip. The emulated RP2040 or RP2350 stops at the first instruction of each of them (watched.mjs, saw() in
// host.h), and this file does the work: it reads the values, says what the function returns, and goes back to the place that called it. Everything above
// runs as on a real board: the rest of the driver, the network code lwIP, the library WiFi. So whole Ethernet frames go in and out here, and router.mjs has
// the other end of them.
// This is our own work. It was written from the values that the package rp2040:rp2040 6.5.0 gives to these functions and expects from them. No code of the
// driver is in it, and nobody compared it with a real board. The times for finding a network are those of the other boards here (runtime/src/wifi.cpp).
//
// The news for the sketch wait in a list, and a line of the chip is HIGH as long as there are some (GPIO 24). Then the driver calls cyw43_ll_process_packets().
// That function hands every piece to one of two others: we write it into the memory that the driver keeps for its lowest part, let the program go on there,
// and make it come back to the start of cyw43_ll_process_packets(), until the list is empty.
import { MS } from '../sensors.mjs';

const FIND = 250, SEARCH = 2415, SCAN = 2400, CHECK = 3000, LOSE = 1000;   // milliseconds. CHECK: until a wrong password is sure, LOSE: until the board sees that the router is gone. These two are guesses
const LAMP = 0, STATION = 0, OWN = 1, MOST = 64, GUESTS = 4;               // LAMP: the light, a pin of the wireless chip. MOST: so many frames wait. A real chip loses the others, too. GUESTS: in the own network, from the guide of the package
const OFF = 254, NOT_FOUND = 1, WRONG_PASSWORD = 4, LOST = 5, SEARCHING = 6;   // for the page. That the board has an address (3), router.mjs says
const EVENT = { network: 0, auth: 3, gone: 11, link: 16, keys: 46, found: 69 };   // cyw43_ll.h: SET_SSID, AUTH, DISASSOC, LINK, PSK_SUP, ESCAN_RESULT
const LEAVE = 0x69, SIGNAL = 0xfe, NAME = 0x32, PLACE = 0x2e, CHANNEL = 0x3a;     // commands for the chip: 2 x the number of the command, +1 when it sets something
const INVALID = -22 >>> 0, IO = -5 >>> 0;
export const ROUTER = Buffer.from([2, 0x5a, 0x5e, 0, 0xff, 1]);
export const macOf = number => Buffer.from([2, 0x5a, 0x5e, 0, 0, number & 255]);
const hex = b => Buffer.from(b).toString('hex'), quote = b => `"${Buffer.from(b).toString()}"`;

export class Wifi {
  /** at: the places of the functions. read(address, bytes), write(address, buffer): the memory of the chip. pin(level): the line that wakes the driver. lamp(level), and
   *  lamp() says if it is on. say(line): to the simulator. hint(words). send(item): to router.mjs, { own, data } is a frame, { link }, { own, up } and { show }, the number for the page, say what changed. number: of the board */
  constructor(chip) { Object.assign(this, chip, { router: { on: false, ssid: Buffer.alloc(0), password: Buffer.alloc(0), rssi: -52 }, now: 0 }); this.forget(); }
  /** What does not live longer than one start of the chip. */
  forget() { Object.assign(this, { list: [], plan: [], back: 0, step: null, wanted: null, joined: false, up: false, power: [2, 200, 1, 1, 10], guests: [], own: null, on: false, ips: ['', ''] }); }
  /** The chip starts again. */
  reset() { if (this.up) this.say('A'); this.forget(); this.send({ reset: true }); this.show(OFF); }
  show(n) { this.send({ show: n }); }
  /** Something happens later, in the time of the chip. what: a word, so that it can be taken back */
  later(what, ms, f) { this.plan.push({ what, t: this.now + ms * MS, f }); }
  never(what) { this.plan = this.plan.filter(p => p.what !== what); }
  tick(now) {
    this.now = now;
    for (const p of this.plan.filter(p => p.t <= now).sort((a, b) => a.t - b.t)) if (this.plan.includes(p)) { this.plan.splice(this.plan.indexOf(p), 1); p.f(); }
  }

  // ---------- news for the sketch ----------
  add(item) { this.list.push(item); this.pin(1); }
  /** A frame from router.mjs. */
  frame(own, data) { if ((own ? this.up : this.joined) && this.list.length < MOST) this.add({ own, data }); }
  /** What the chip says about itself: cyw43_async_event_t, all numbers in the order of this processor. */
  event(type, { status = 0, reason = 0, flags = 0, own = 0, scan } = {}) {
    const b = Buffer.alloc(140);
    b.writeUInt16LE(flags, 2); b.writeUInt32LE(type, 4); b.writeUInt32LE(status, 8); b.writeUInt32LE(reason, 12); b[46] = own;
    if (scan) { ROUTER.copy(b, 68); b[78] = scan.ssid.length; scan.ssid.copy(b, 79, 0, 32); b.writeUInt16LE(6, 132); b[136] = scan.password.length ? 5 : 0; b.writeInt16LE(Math.round(scan.rssi), 138); }   // 5: WPA2
    this.add({ type, own: !!own, data: b });
  }

  /** What the station waits for is not true any more. */
  drop() { this.never('join'); this.never('lose'); this.list = this.list.filter(i => i.own || i.type === EVENT.found); }

  // ---------- the network of the router ----------
  /** "N on internet rssi s... p...", see runtime/src/sim.h */
  route(router) {
    this.router = router;
    const { wanted } = this, here = wanted && router.on && router.ssid.equals(wanted.ssid) && (!router.password.length || router.password.equals(wanted.password));
    this.never('lose');
    if (this.joined && !here) this.later('lose', LOSE, () => {
      this.joined = false; this.send({ link: false }); this.show(LOST); this.event(EVENT.link, { reason: 4 });
      this.hint('The connection to the router is gone. The Wi-Fi library of this board does not come back by itself: when WiFi.status() is not WL_CONNECTED in loop(), the sketch has to call WiFi.begin() again.');
    });
  }
  join(ssid, password, open, place) {
    this.drop();
    if (this.joined) this.send({ link: false });
    this.wanted = { ssid, password }; this.joined = false; this.show(SEARCHING);
    if (!ssid.length || ssid.length > 32) { this.hint(ssid.length ? 'The name of a Wi-Fi network has at most 32 letters.' : 'WiFi.begin() needs the name of a network.'); return INVALID; }
    if (!open && password.length < 8) this.hint('A Wi-Fi password has at least 8 letters.');
    const here = () => this.router.on && this.router.ssid.equals(ssid) && (!place || place.equals(ROUTER));
    this.later('join', here() ? FIND : SEARCH, () => {
      const { router } = this;
      if (!here()) { this.hint(`There is no Wi-Fi network with the name ${quote(ssid)} here.`); this.show(NOT_FOUND); return this.event(EVENT.network, { status: 3 }); }
      if (router.password.length && !router.password.equals(password)) {
        this.event(EVENT.auth);
        return this.later('join', CHECK, () => { this.hint('The Wi-Fi password in the sketch is not the password of the router.'); this.show(WRONG_PASSWORD); this.event(EVENT.keys, { status: 8, reason: 14 }); });
      }
      this.event(EVENT.auth); this.event(EVENT.link, { flags: 1 }); this.event(EVENT.network); this.event(EVENT.keys, { status: 6 });
      this.joined = true; this.send({ link: true });
    });
    return 0;
  }
  leave() {
    const was = this.wanted;
    this.drop();
    if (this.joined) this.send({ link: false });
    this.wanted = null; this.joined = false; this.show(OFF);
    if (was) this.event(EVENT.gone);
  }
  scan() {
    this.never('scan');
    this.later('scan', SCAN, () => { if (this.router.on) this.event(EVENT.found, { status: 8, scan: this.router }); this.event(EVENT.found); });
  }

  // ---------- the own network ----------
  ownUp(up) {
    if (up) this.say(`A s${hex(this.own.ssid)} p${hex(this.own.password)}`); else if (this.up) this.say('A');
    if (up !== this.up || up) this.event(EVENT.link, { flags: +up, own: 1 });
    this.up = up; this.guests = []; this.send({ own: true, up });
  }

  /** The addresses that the sketch has now, one for each network. A fixed one from WiFi.config() is in no message, so router.mjs could not see it. */
  has(list) {
    const { ips } = this, was = [...ips], here = [this.joined, this.up];
    for (const own of [OWN, STATION]) if (!here[own] || !list.includes(ips[own])) ips[own] = '';
    for (const own of [OWN, STATION]) if (here[own]) { ips[own] ||= list.find(ip => ip !== ips[1 - own]) || ''; if (ips[own] && ips[own] !== was[own]) this.send({ own: !!own, ip: ips[own] }); }
  }

  // ---------- the functions of the driver ----------
  /** The program is at the start of a function. r: its 16 registers, they can be changed. Returns where it goes on. */
  call(what, r) {
    const { at } = this, more = n => this.read(r[13] + 4 * n, 4).readUInt32LE();   // more: the values after the fourth one are on the stack
    const answer = calls[what].call(this, r, more);
    if (Array.isArray(answer)) { const [to, ...values] = answer; values.forEach((v, i) => { r[i] = v; }); r[14] = at[what] | 1; return at[to]; }   // the program goes on in another function, and then it comes here again
    if (answer !== undefined) r[0] = answer;
    return r[14];
  }
  /** Runs these functions of the driver one after the other, and then the end. */
  steps(r, names) {
    this.step ??= { back: r[14], left: [...names] };
    const next = this.step.left.shift();
    if (next) return [next];
    r[14] = this.step.back; this.step = null;
  }
}

/** self is always the first value. */
const calls = {
  // The pins of the wireless chip get their settings, and it starts. That takes a quarter of a second, here too: the driver has the pauses inside
  cyw43_ll_bus_init(r) { const next = this.steps(r, ['cyw43_spi_gpio_setup', 'cyw43_spi_reset']); if (next) return next; this.on = true; return 0; },
  cyw43_ll_deinit() { this.never('scan'); if (this.up) this.ownUp(false); this.leave(); this.list = []; this.pin(0); this.on = false; },
  cyw43_ll_bus_sleep() {},
  cyw43_ll_has_work() { return +!!this.list.length; },
  cyw43_ll_bt_has_work() { return 0; },
  cyw43_ll_process_packets(r) {
    if (!this.back) this.back = r[14];
    const item = this.list.shift(), self = this.at.cyw43_state;
    if (!item) { this.pin(0); r[14] = this.back; this.back = 0; return; }
    this.write(self + 8, item.data);
    return item.type === undefined ? ['__wrap_cyw43_cb_process_ethernet', self, +item.own, item.data.length, self + 8] : ['cyw43_cb_process_async_event', self, self + 8];
  },
  cyw43_ll_ioctl([, cmd, length, to], more) {
    const own = more(0) === OWN, answer = Buffer.alloc(Math.min(length, 512));
    if (cmd === LEAVE) { if (own) { if (this.up) this.ownUp(false); } else this.leave(); return 0; }
    if (cmd & 1) return 0;
    if (cmd === SIGNAL || cmd === CHANNEL) answer.writeInt32LE(cmd === SIGNAL ? Math.round(this.router.rssi) : 6); else if (cmd === PLACE) ROUTER.copy(answer); else if (cmd === NAME && this.wanted) { answer.writeUInt32LE(this.wanted.ssid.length); this.wanted.ssid.copy(answer, 4); }
    if (length) this.write(to, answer);
    return 0;
  },
  cyw43_ll_send_ethernet([, own, length, from], more) {
    let data = Buffer.alloc(0);
    if (!more(0)) data = this.read(from, length);
    else for (let p = from, i = 0; p && i < 32; i++) { const head = this.read(p, 12); data = Buffer.concat([data, this.read(head.readUInt32LE(4), head.readUInt16LE(10))]); p = head.readUInt32LE(0); }   // lwIP, struct pbuf: next, payload, tot_len, len
    if (own === OWN ? this.up : this.joined) this.send({ own: own === OWN, data });
    return 0;
  },
  cyw43_ll_wifi_on() { return 0; },
  cyw43_ll_wifi_pm([, a, b, c], more) { this.power = [a, b, c, more(0), more(1)]; return 0; },
  cyw43_ll_wifi_get_pm([, a, b, c], more) { [a, b, c, more(0), more(1)].forEach((to, i) => { const v = Buffer.alloc(4); v.writeUInt32LE(this.power[i]); this.write(to, v); }); return 0; },
  cyw43_ll_wifi_scan() { this.scan(); return 0; },
  cyw43_ll_wifi_join([, length, name, keys], more) { const key = more(0), place = more(2); return this.join(this.read(name, Math.min(length, 100)), more(1) ? this.read(key, Math.min(keys, 100)) : Buffer.alloc(0), !more(1), place ? this.read(place, 6) : null); },
  cyw43_ll_wifi_set_wpa_auth() {},
  cyw43_ll_wifi_rejoin() { if (this.wanted) this.join(this.wanted.ssid, this.wanted.password, !this.wanted.password.length); },
  cyw43_ll_wifi_get_bssid([, to]) { if (!this.joined) return IO; this.write(to, ROUTER); return 0; },
  cyw43_ll_wifi_ap_init([, length, name, auth], more) {
    const ssid = this.read(name, Math.min(length, 32)), password = auth ? this.read(more(1), Math.min(more(0), 63)) : Buffer.alloc(0);
    this.own = null;
    if (!ssid.length) { this.hint('WiFi.beginAP() needs a name with 1 to 32 letters.'); return INVALID; }
    if (auth && password.length < 8) { this.hint('WiFi.beginAP(): the password needs 8 to 63 letters. Without a password the network is open.'); return INVALID; }
    this.own = { ssid, password };
    return 0;
  },
  cyw43_ll_wifi_ap_set_up([, up]) { this.ownUp(!!up && !!this.own); return 0; },
  cyw43_ll_wifi_ap_get_stas([, count, list]) { const n = Buffer.alloc(4); n.writeUInt32LE(list ? Math.min(this.guests.length, this.read(count, 4).readUInt32LE()) : GUESTS); this.write(count, n); if (list && n[0]) this.write(list, Buffer.concat(this.guests).subarray(0, 6 * n[0])); return 0; },   // without a list: how many can there be?
  cyw43_ll_gpio_set([, pin, level]) { if (pin === LAMP) this.lamp(level & 1); return 0; },
  cyw43_ll_gpio_get([, pin, to]) { this.write(to, Buffer.from([pin === LAMP ? +this.lamp() : +(pin === 2)])); return 0; },   // 2: is the USB cable there?
  cyw43_ll_wifi_get_mac([, to]) { this.write(to, macOf(this.number)); return 0; },
  cyw43_ll_wifi_update_multicast_filter() { return 0; },
  cyw43_btbus_init() { this.hint('The simulator does not have the Bluetooth of the Pico W and the Pico 2 W yet. Their Wi-Fi works, and everything else too.'); return IO; }
};
