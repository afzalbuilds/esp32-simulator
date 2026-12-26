import board from './board.mjs';
import button from './button.mjs';
import buzzer from './buzzer.mjs';
import dht22 from './dht22.mjs';
import led from './led.mjs';
import { fan, pump } from './motor.mjs';
import pir from './pir.mjs';
import potentiometer from './potentiometer.mjs';
import relay from './relay.mjs';
import resistor from './resistor.mjs';
import rgb from './rgb-led.mjs';
import soil from './soil.mjs';
import supply from './supply.mjs';

export const parts = Object.fromEntries([board, led, rgb, buzzer, resistor, supply, button, potentiometer, dht22, soil, pir, relay, fan, pump].map(p => [p.type, p]));

/** Makes a part from an entry in circuit.json. Unknown settings are kept out, missing ones get their start value. */
export function create(entry) {
  const kind = parts[entry.type];
  if (!kind) throw new Error(`Unknown part "${entry.type}" in circuit.json`);
  const props = Object.fromEntries(Object.entries(kind.props || {}).map(([k, v]) => [k, entry.props?.[k] ?? v.value]));
  const input = Object.fromEntries(Object.entries(kind.input || {}).map(([k, v]) => [k, entry.input?.[k] ?? v]));
  return { id: String(entry.id), type: entry.type, x: +entry.x || 0, y: +entry.y || 0, props, input, mem: {}, view: {} };
}
