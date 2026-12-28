// Real hardware mode: the settings memory of the chip (NVS). Preferences and the Wi-Fi program of Espressif save there. This reads one
// value. A page has 4096 bytes: a head of 32 bytes, two bits for the state of every entry, and then 126 entries of 32 bytes.
const FROM = 0x9000, TO = 0xe000, WRITTEN = 2, NUMBER = 1, BYTES = 0x42;

/** flash: the whole flash memory. Returns the bytes of the newest value with this name, or null. */
export function saved(flash, space, name) {
  const all = [], v = new DataView(flash.buffer, flash.byteOffset, flash.byteLength);
  for (let page = FROM; page < TO; page += 4096) for (let i = 0; i < 126;) {
    const at = page + 64 + 32 * i, [group, type, count] = flash.subarray(at, at + 3);
    if ((flash[page + 32 + (i >> 2)] >> i % 4 * 2 & 3) !== WRITTEN) { i++; continue; }
    all.push({ group, type, at, key: Buffer.from(flash.subarray(at + 8, at + 24)).toString('latin1').split('\0')[0] });
    i += Math.max(1, count);
  }
  const group = all.find(e => e.group === 0 && e.type === NUMBER && e.key === space), e = group && all.findLast(e => e.group === flash[group.at + 24] && e.type === BYTES && e.key === name);
  return e ? Buffer.from(flash.subarray(e.at + 32, e.at + 32 + v.getUint16(e.at + 24, true))) : null;
}
