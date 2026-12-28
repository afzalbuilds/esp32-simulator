// A browser on this computer cannot reach the address of the simulated board, for example 192.168.4.1. It opens localhost:8080.
// Some sketches look at the address: WiFiManager sends every other name to 192.168.4.1. And many pages open a second connection
// to the board, to port 81 or to an address without a port. So the simulator translates the addresses:
//   - the browser asks: "Host: localhost:8080" becomes "Host: 192.168.4.1"
//   - the board answers: "Location: http://192.168.4.1/wifi" becomes "Location: http://localhost:8080/wifi"
//   - a page for a browser gets one script at its start. It translates the addresses that the page opens later.
// Everything else goes through as it is.
import { Transform } from 'node:stream';

const bytes = text => Buffer.from(text, 'latin1');
const valueOf = (head, name) => new RegExp(`^${name}:[ \\t]*(.*?)[ \\t]*$`, 'im').exec(head)?.[1];

/** Waits for the empty line after the head of a message. fits(text): can this still be a head? done(stream, head, rest, all): head is null when it is something else. */
function headFirst(fits, patience, done) {
  let held = Buffer.alloc(0), timer, over = false;
  const finish = (stream, head, rest) => { over = true; clearTimeout(timer); done(stream, head, rest, held); };
  return {
    take(stream, piece) {
      if (over) return false;
      clearTimeout(timer);
      held = Buffer.concat([held, piece]);
      const text = held.toString('latin1'), end = /\r?\n\r?\n/.exec(text);
      if (!fits(text) || (!end && held.length > 16384)) finish(stream, null);
      else if (end) finish(stream, text.slice(0, end.index), held.subarray(end.index + end[0].length));
      else timer = setTimeout(() => finish(stream, null), patience);
      return true;
    },
    end(stream) { if (!over) finish(stream, null); }
  };
}

/** This runs in the page of the board. */
const inPage = (board, more, ports) => `<script>/* Added by the simulator: this browser cannot reach ${board}, so the addresses of the board are translated. */
(()=>{const board=${JSON.stringify([board, ...more])},ports=${JSON.stringify(ports)},to=a=>{try{const u=new URL(a,location),p=ports[u.port||80];if(p&&u.host!==location.host&&(board.includes(u.hostname)||u.hostname===location.hostname)){u.hostname=location.hostname;u.port=p;return u.href}}catch{}return a};
for(const n of["WebSocket","EventSource"]){const C=window[n];window[n]=class extends C{constructor(a,...b){super(to(a),...b)}}}
const get=window.fetch,open=XMLHttpRequest.prototype.open;window.fetch=(a,...b)=>get(typeof a==="string"||a instanceof URL?to(a):a,...b);XMLHttpRequest.prototype.open=function(m,a,...b){return open.call(this,m,to(a),...b)};
for(const e of["click","submit"])addEventListener(e,v=>{const t=v.target.closest?.(e==="click"?"a[href]":"form[action]"),n=e==="click"?"href":"action";if(t&&to(t[n])!==t[n])t[n]=to(t[n])},true)})()</script>`;

/** board: the address that the sketch knows. door: { port, address }. all(): every open door of the board. names(): { list: other names of the board, every: all names lead to it }. */
export function translator(board, door, all, names = () => ({})) {
  let name = 'localhost', port = door.address, forBrowser = false;   // how the browser calls this door
  const ports = () => Object.fromEntries(all().filter(d => d.address).map(d => [d.port, port + d.address - door.address]));
  const more = () => (names().list || []).map(n => n.toLowerCase()), escaped = n => n.replace(/[^\w-]/g, '\\$&');
  // With a DNS server that says "I am everybody", the board can send a phone to any name. A page of the real internet cannot come from there.
  const addresses = text => (names().every ? text.replace(/^(location:[ \t]*http:\/\/)[^/:\s]+/im, `$1${board}`) : text).replace(new RegExp(`//(?:${[board, ...more()].map(escaped).join('|')})(?::(\\d+))?(?![\\w.-])`, 'gi'), (as, p) => { const to = ports()[p || 80]; return to ? `//${name}:${to}` : as; });

  const request = headFirst(t => /^[A-Z]{1,7}( [^\r\n]*)?($|\r|\n)/.test(t), 60, (stream, head, rest, everything) => {
    const host = head && /^[A-Z]+ [^\n]* HTTP\/1\.[01]\r?(\n|$)/.test(head) && valueOf(head, 'host');
    if (!host) { if (everything.length) stream.push(everything); return; }
    const [, n, p] = /^(\[[^\]]*\]|[^:]*)(?::(\d+))?$/.exec(host) || [];
    if (n) { name = n; port = +(p || 80); }
    forBrowser = /text\/html/i.test(valueOf(head, 'accept') || '');
    const own = door.port === 80 ? board : `${board}:${door.port}`;
    stream.push(bytes(`${head.replace(/^(host:[ \t]*)[^\r\n]*/im, (_, a) => a + own).replace(/^((?:origin|referer):[ \t]*https?:\/\/)([^/\r\n]*)/gim, (as, a, from) => from === host ? a + own : as)}\r\n\r\n`));
    if (rest.length) stream.push(rest);
  });

  let page = null, timer;   // the start of a page, until the place for the script is found
  const look = (stream, now) => {
    clearTimeout(timer);
    const text = page.held.toString('latin1'), line = page.chunked ? /^([0-9a-f]+)[^\n]*\n/i.exec(text) : null;   // chunked: every piece begins with its size
    const from = line ? line[0].length : 0, size = line ? parseInt(line[1], 16) : 0, start = text.slice(from, line ? from + size : undefined);
    const last = now || start.length > 2000 || (line && start.length === size) || (page.length && start.length >= page.length);
    const place = page.chunked && !size ? null : /<head\b[^>]*>/i.exec(start) || (last ? /<html\b[^>]*>/i.exec(start) || /<!doctype\b[^>]*>/i.exec(start) || /^\s*(?=<)/.exec(start) : null);
    if (!place && !last) { timer = setTimeout(() => look(stream, true), 100); return; }
    let { lines, held } = page;
    if (place) {
      const script = inPage(board, more(), ports()), at = from + place.index + place[0].length;
      held = Buffer.concat([...(line ? [bytes(line[0].replace(line[1], (size + script.length).toString(16))), held.subarray(from, at)] : [held.subarray(0, at)]), bytes(script), held.subarray(at)]);
      if (page.length) lines = lines.replace(/^(content-length:[ \t]*)\d+/im, (_, a) => a + (page.length + script.length));
    }
    page = null;
    stream.push(Buffer.concat([bytes(`${lines}\r\n\r\n`), held]));
  };
  const answer = headFirst(t => 'HTTP/1.'.startsWith(t.slice(0, 7)), 1000, (stream, head, rest, everything) => {
    if (head === null) { if (everything.length) stream.push(everything); return; }
    const length = valueOf(head, 'content-length'), lines = addresses(head);
    if (forBrowser && /^HTTP\/1\.[01] 200/.test(head) && /^text\/html/i.test(valueOf(head, 'content-type') || '') && !valueOf(head, 'content-encoding') && length !== '0') {
      page = { lines, held: rest, length: +length || 0, chunked: /chunked/i.test(valueOf(head, 'transfer-encoding') || '') };
      look(stream, false);
    } else stream.push(Buffer.concat([bytes(`${lines}\r\n\r\n`), rest]));
  });
  return {
    toBoard: new Transform({ transform(piece, _, done) { if (!request.take(this, piece)) this.push(piece); done(); }, flush(done) { request.end(this); done(); } }),
    toBrowser: new Transform({
      transform(piece, _, done) { if (!answer.take(this, piece)) { if (page) { page.held = Buffer.concat([page.held, piece]); look(this, false); } else this.push(piece); } done(); },
      flush(done) { answer.end(this); if (page) look(this, true); done(); }
    })
  };
}
