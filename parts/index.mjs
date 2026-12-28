import board from './board.mjs';
import button from './button.mjs';
import buzzer from './buzzer.mjs';
import { hc165, hc595 } from './chips.mjs';
import { dht11, dht22 } from './dht22.mjs';
import { max7219, sevenSegment, tm1637 } from './digits.mjs';
import { bh1750, bme280, ds3231, mpu6050 } from './i2c-sensors.mjs';
import { encoder, joystick, keypad, slideSwitch, touch } from './inputs.mjs';
import { flame, hall, line, obstacle, rain, reed, tilt, vibration, waterLevel } from './kit-sensors.mjs';
import { lcd, lcdWires } from './lcd.mjs';
import led from './led.mjs';
import { gps, infrared, rfid, sdCard, terminal } from './modules.mjs';
import { dcMotor, diode, l298n, servo, stepDriver, stepper, transistor } from './motion.mjs';
import { fan, pump } from './motor.mjs';
import neopixel from './neopixel.mjs';
import oled from './oled.mjs';
import pir from './pir.mjs';
import potentiometer from './potentiometer.mjs';
import relay from './relay.mjs';
import resistor from './resistor.mjs';
import rgb from './rgb-led.mjs';
import { ds18b20, gas, hcsr04, hx711, ldr, lightSensor, ntc } from './sensors.mjs';
import soil from './soil.mjs';
import supply from './supply.mjs';
import tftTouch from './tft-touch.mjs';
import tft from './tft.mjs';

export const parts = Object.fromEntries([board,
  led, rgb, neopixel, buzzer,
  resistor, supply, transistor, diode,
  button, slideSwitch, potentiometer, joystick, keypad, encoder, touch,
  dht22, dht11, ds18b20, ntc, bme280, gas,
  hcsr04, pir, obstacle, line, reed, hall, tilt, vibration, mpu6050,
  lightSensor, ldr, bh1750, flame, soil, rain, waterLevel, hx711, ds3231,
  relay, fan, pump,
  servo, dcMotor, l298n, stepper, stepDriver,
  oled, lcd, lcdWires, tft, tftTouch, sevenSegment, tm1637, max7219,
  hc595, hc165,
  sdCard, rfid, gps, infrared, terminal].map(p => [p.type, p]));

/** Some parts change their size and their pins with their settings. */
export const pinsOf = p => { const { pins } = parts[p.type]; return typeof pins === 'function' ? pins.call(parts[p.type], p) : pins; };
export const sizeOf = p => { const { size } = parts[p.type]; return typeof size === 'function' ? size.call(parts[p.type], p) : size; };

/** Makes a part from an entry in circuit.json. Unknown settings are kept out, missing ones get their start value. */
export function create(entry) {
  const kind = parts[entry.type];
  if (!kind) throw new Error(`Unknown part "${entry.type}" in circuit.json`);
  const props = Object.fromEntries(Object.entries(kind.props || {}).map(([k, v]) => [k, entry.props?.[k] ?? v.value]));
  const input = Object.fromEntries(Object.entries(kind.input || {}).map(([k, v]) => [k, entry.input?.[k] ?? v]));
  return { id: String(entry.id), type: entry.type, x: +entry.x || 0, y: +entry.y || 0, props, input, mem: {}, view: {} };
}
