import board from './board.mjs';
import { boardOf } from './boards/index.mjs';
import button from './button.mjs';
import buzzer from './buzzer.mjs';
import { hc165, hc595 } from './chips.mjs';
import { dht11, dht22 } from './dht22.mjs';
import { max7219, sevenSegment, tm1637 } from './digits.mjs';
import { aht20, bme680, bmp180, sht31 } from './i2c-air.mjs';
import { bh1750, bme280, ds1307, ds3231, mpu6050 } from './i2c-sensors.mjs';
import { encoder, joystick, keypad, slideSwitch, touch } from './inputs.mjs';
import { flame, hall, line, obstacle, rain, reed, tilt, vibration, waterLevel } from './kit-sensors.mjs';
import { vl53l0x } from './laser.mjs';
import { ads1115, ina219 } from './meters.mjs';
import { apds9960, max30102 } from './optical.mjs';
import { pcf8574 } from './pcf8574.mjs';
import { pca9685 } from './servo-driver.mjs';
import { lcd, lcdWires } from './lcd.mjs';
import led from './led.mjs';
import { gps, infrared, rfid, sdCard, terminal } from './modules.mjs';
import { dcMotor, diode, l293d, l298n, l9110s, servo, stepDriver, stepper, transistor } from './motion.mjs';
import { fan, pump } from './motor.mjs';
import neopixel from './neopixel.mjs';
import oled from './oled.mjs';
import { amplifier, photocell } from './on-board.mjs';
import pir from './pir.mjs';
import potentiometer from './potentiometer.mjs';
import relay from './relay.mjs';
import { lora } from './lora.mjs';
import resistor from './resistor.mjs';
import rgb from './rgb-led.mjs';
import { ds18b20, gas, hcsr04, hx711, ldr, lightSensor, ntc } from './sensors.mjs';
import { rs485, soilProbe } from './rs485.mjs';
import { canCable, canModule, car } from './can.mjs';
import soil from './soil.mjs';
import { inmp441, max98357a, pdmMicrophone } from './sound.mjs';
import supply from './supply.mjs';
import tftTouch, { display } from './tft-touch.mjs';
import tft from './tft.mjs';
import { max6675 } from './thermocouple.mjs';

export const parts = Object.fromEntries([board,
  led, rgb, neopixel, buzzer, max98357a,
  resistor, supply, transistor, diode,
  button, slideSwitch, potentiometer, joystick, keypad, encoder, touch,
  dht22, dht11, ds18b20, ntc, bme280, bmp180, aht20, sht31, bme680, max6675, gas,
  hcsr04, vl53l0x, pir, obstacle, line, reed, hall, tilt, vibration, mpu6050,
  lightSensor, ldr, bh1750, flame, soil, soilProbe, rain, waterLevel, inmp441, hx711, ina219, ads1115, max30102, apds9960, ds3231, ds1307,
  relay, fan, pump,
  servo, pca9685, dcMotor, l298n, l293d, l9110s, stepper, stepDriver,
  oled, lcd, lcdWires, tft, tftTouch, sevenSegment, tm1637, max7219,
  hc595, hc165, pcf8574,
  sdCard, rfid, gps, infrared, lora, rs485, canModule, canCable, car, terminal,
  display, photocell, amplifier, pdmMicrophone].map(p => [p.type, p]));   // the last ones belong to a board: they have no group, and no circuit.json can name them
/** The types for a circuit.json. */
export const types = Object.keys(parts).filter(t => t === 'board' || parts[t].group);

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
/** The parts that a board carries, for example its display. circuit.json does not have them. "carried" is what the data of the board says about them. A display lies as the board lies. */
export const carriedBy = board => (boardOf(board).carries || []).map(c => Object.assign(create({ id: `${board.id}-${c.id}`, type: c.type, props: { position: board.props.position, ...c.props } }), { carried: c }));
