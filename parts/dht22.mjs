import { moveSlider, SENSORS, set, slider, text } from './shared.mjs';
/** The older DHT11 is blue, measures from 0 to 50 degrees, and gives whole numbers. */
const dht = old => ({
  type: old ? 'dht11' : 'dht22', label: `${old ? 'DHT11' : 'DHT22'} temperature and humidity`, group: SENSORS.air, size: [190, 172],
  pins: { vcc: { x: 60, y: 166, side: 'bottom', label: '+' }, data: { x: 95, y: 166, side: 'bottom', label: 'OUT' }, gnd: { x: 130, y: 166, side: 'bottom', label: '−' } },
  props: {},
  input: { celsius: 24, humidity: 45 },
  solve(c, p) { c.resistor('vcc', 'data', 10000); c.resistor('vcc', 'gnd', 4000); },
  after(c, p) { p.mem.powered = c.volts('vcc', 'gnd') > 2.9; return false; },
  // The answer to the sketch is made in runtime/src/devices/dht22.cpp. Here we only say which pin has the sensor.
  device(c, p) { return p.mem.powered ? c.gpio('data').map(pin => ({ kind: 'dht22', pin, old, values: [p.input.celsius, p.input.humidity] })) : []; },
  measure: () => ({}),
  view: (m, p) => ({ ...p.input, off: !p.mem.powered }),
  draw: () => `<path d="M60 148V166M95 148V166M130 148V166" class="leg"/><rect x="4" y="4" width="182" height="146" rx="10" fill="${old ? '#8ec5ee' : '#f3f5f3'}" stroke="${old ? '#4f93c4' : '#aab4b0'}" stroke-width="2"/>
    <path d="M20 16h150M20 24h150" stroke="${old ? '#5fa3d3' : '#c4ccc8'}" stroke-width="3" stroke-dasharray="14 6"/>
    ${text(18, 50, 'Temperature', { anchor: 'start' })}${text(172, 50, '', { anchor: 'end', class: 'part-text strong', id: 't' })}${slider('celsius', { min: old ? 0 : -20, max: old ? 50 : 60, step: old ? 1 : 0.5, x: 22, y: 67, w: 146, label: 'Temperature in degrees Celsius' })}
    ${text(18, 98, 'Humidity', { anchor: 'start' })}${text(172, 98, '', { anchor: 'end', class: 'part-text strong', id: 'h' })}${slider('humidity', { min: 0, max: 100, x: 22, y: 115, w: 146, label: 'Humidity in percent' })}
    ${text(60, 144, '+', { class: 'part-text' })}${text(95, 144, 'OUT', { class: 'part-text small' })}${text(130, 144, '−', { class: 'part-text' })}`,
  update(root, p) { moveSlider(root, 'celsius', p.input.celsius); moveSlider(root, 'humidity', p.input.humidity); set(root, 't', `${Number(p.input.celsius).toFixed(old ? 0 : 1)} °C`); set(root, 'h', `${p.input.humidity} %`); }
});
export const dht22 = dht(false), dht11 = dht(true);
