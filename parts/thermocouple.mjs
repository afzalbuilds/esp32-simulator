import { moveSlider, pads, pcb, power, press, row, SENSORS, set, slider, text, weak } from './shared.mjs';
// The MAX6675 measures very hot things with a probe of two metals. 16 bits: a zero, 12 bits with the temperature in steps of 0.25 °C, a 1 when no probe is
// there, and two more bits. While CS is LOW it does not measure. CS HIGH starts a measurement of 0.22 seconds, and CS LOW stops it: then the old value comes again.
const pins = row({ gnd: 'GND', vcc: 'VCC', sck: 'SCK', cs: 'CS', so: 'SO' }, 'left', 8, 36, 28), TAKES = 220000;
export const max6675 = {
  type: 'max6675', label: 'Thermocouple with MAX6675', group: SENSORS.air, size: [330, 168], pins, props: {}, input: { celsius: 25, loose: false },
  solve: c => c.resistor('vcc', 'gnd', 4700),
  after(c, p) { const changed = power(c, p, 3); p.mem.risky = p.mem.volts > 3.9 && c.high < 4; return changed; },
  spi: {
    answers: true, pins: { miso: 'so' },
    select(p, on, api) {
      const m = p.mem, now = api.time;
      if (!m.on) return 0;
      if (!on) { m.from = now; return 0; }
      if (now < (m.from || 0) || now - (m.from || 0) >= TAKES) { m.bits = Math.round(p.input.celsius * 4) << 3 | (p.input.loose ? 4 : 0); m.early = 0; }
      else if (++m.early > 8) api.hint('The MAX6675 needs 0.22 seconds for one measurement, and every reading stops it. This sketch reads too often, so the same old value comes again. Wait at least 250 ms.');
      return (m.bits ||= 0) >> 8;
    },
    byte: p => (p.mem.bits || 0) & 255
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 3, 'The MAX6675 needs 3.3 V.') || (p.mem.risky ? 'With 5 V, SO also gives 5 V: too much for a pin of the board. Use 3V3.' : '') }),
  draw: () => `${pcb(150, 168, '#1f5f9e', false)}<rect x="68" y="20" width="46" height="34" rx="3" fill="#15191b"/>${text(76, 154, 'MAX6675', { anchor: 'start', class: 'part-text light small' })}<rect x="112" y="66" width="34" height="58" rx="3" fill="#2f8f63"/><circle cx="129" cy="82" r="8" fill="#cfd6d8"/><circle cx="129" cy="108" r="8" fill="#cfd6d8"/>
    <g data-id="wires"><path d="M129 82H196M129 108C160 108 160 90 196 90" fill="none" stroke="#c33d3d" stroke-width="4"/><path d="M129 108C160 108 160 90 196 90" fill="none" stroke="#2f6fed" stroke-width="4"/></g><rect x="194" y="78" width="118" height="16" rx="8" fill="#b9c2c5" stroke="#8a9499" stroke-width="2"/><circle data-id="tip" cx="306" cy="86" r="12"/>
    ${text(238, 122, '', { class: 'part-text strong', id: 'value' })}${slider('celsius', { min: 0, max: 1000, x: 172, y: 146, w: 134, label: 'Temperature at the tip in degrees Celsius' })}
    ${press({ toggle: 'loose' }, 'Probe: connect it or take it off', `<rect x="164" y="16" width="146" height="36" rx="18" class="pill" data-id="pill"/>${text(237, 39, '', { class: 'part-text strong', id: 'probe' })}`)}${pads(pins)}`,
  update(root, p) {
    const { celsius, loose } = p.input, hot = Math.min(1, celsius / 700);
    moveSlider(root, 'celsius', celsius); set(root, 'value', `${celsius} °C`); set(root, 'probe', loose ? 'Probe is off' : 'Probe is on');
    root.querySelector('[data-id=wires]').style.opacity = loose ? 0 : 1; root.querySelector('[data-id=tip]').setAttribute('fill', `rgb(${Math.round(120 + 135 * hot)} ${Math.round(130 - 60 * hot)} ${Math.round(135 - 110 * hot)})`);
  }
};
