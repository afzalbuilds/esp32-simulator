import { press, text } from '../shared.mjs';
// The Arduino Nano R4 with the RA4M1. Pins, the lights and the pads on the board:
//   https://docs.arduino.cc/resources/pinouts/ABX00142-full-pinout.pdf
//   https://docs.arduino.cc/resources/datasheets/ABX00142-datasheet.pdf
//   https://docs.arduino.cc/resources/schematics/ABX00142-schematics.pdf
// Names: variants/NANOR4 of the package arduino:renesas_uno, https://github.com/arduino/ArduinoCore-renesas/tree/main/variants
// The yellow light is at pin 22 and not at D13. The RGB light is three lights between 5 V and the pins 23 to 25: each one is on at LOW.
// The pads SDA1, SCL1 and the Qwiic socket are the second I2C bus, Wire1, with 3.3 V.
// Drawn by us, in the look of this simulator.
const width = 212, height = 506, middle = width / 2, small = { class: 'part-text light small' };
const hole = (x, y) => `<circle cx="${x}" cy="${y}" r="7" fill="#c8a951"/><circle cx="${x}" cy="${y}" r="4" fill="#e7ece6"/>`;
const legs = Array.from({ length: 7 }, (_, i) => `<path d="M${82 + i * 8} 290v-8M${82 + i * 8} 354v8M74 ${298 + i * 8}h-8M138 ${298 + i * 8}h8" stroke="#c3cacc" stroke-width="3.5"/>`).join('');
export default {
  name: 'Arduino Nano R4', inShort: 'Small, with an RGB light. HIGH is 5 V.', maker: 'Arduino', from: 'https://docs.arduino.cc/hardware/nano-r4/', chip: 'ra4m1', arduino: 'nanor4', usb: true, flash: 0.25, psram: 0, interrupts: '0-3 8 12 13 15-20', better: { RX: 0, TX: 1 },
  left: 'D13=13 3V3 AREF A0=14 A1=15 A2=16 A3=17 A4=18 A5=19 A6=20 A7=21 5V BOOT GND.1 VIN', right: 'D12=12 D11=11 D10=10 D9=9 D8=8 D7=7 D6=6 D5=5 D4=4 D3=3 D2=2 GND.2 RST D0=0 D1=1',
  sockets: [{ side: 'left', x: 36, y: 478, pins: 'SDA1=27' }, { side: 'right', x: width - 36, y: 478, pins: 'SCL1=26' }, { side: 'left', x: 68, y: 417, pins: 'VBATT' }],
  prints: { '3V3': '3.3V' },
  hidden: { LED: { gpio: 22, x: 37, y: 40 }, LEDR: { gpio: 23, x: 145, y: 113 }, LEDG: { gpio: 24, x: 145, y: 113 }, LEDB: { gpio: 25, x: 145, y: 113 } },
  names: `SS=10 CS=10 MOSI=11 MISO=12 SCK=13 SDA=18 SCL=19 DAC=14 LED_BUILTIN=22 LEDR=23 LEDG=24 LEDB=25 A0=14 A1=15 A2=16 A3=17 A4=18 A5=19 A6=20 A7=21 ${Array.from({ length: 16 }, (_, i) => `D${i}=${i}`).join(' ')}`,
  uses: {
    22: 'the yellow light', 23: 'red of the RGB light', 24: 'green of the RGB light', 25: 'blue of the RGB light',
    26: 'SCL of the second I2C bus (Wire1), for parts with 3.3 V only', 27: 'SDA of the second I2C bus (Wire1), for parts with 3.3 V only',
    AREF: 'the reference voltage for analogRead()', RST: 'connected with GND, it restarts the board', BOOT: 'for the boot mode of the chip: connect nothing there', VBATT: 'for a battery of 1.6 to 3.6 V that keeps the clock of the chip running'
  },
  led: { gpio: 22, on: 1, volts: 2, ohms: 1000, colors: ['#5d5636', '#ffd94a'] }, trio: { red: 23, green: 24, blue: 25, volts: [1.8, 2.6, 2.7], ohms: 1000 }, boot: null,
  width, height, top: 66,
  draw: () => `<rect x="6" y="12" width="${width - 12}" height="${height - 14}" rx="4" fill="#17456b"/>${hole(20, 27)}${hole(width - 20, 27)}${hole(20, height - 18)}${hole(width - 20, height - 18)}
    <rect x="62" y="0" width="88" height="86" rx="12" fill="#c3cacc"/><rect x="72" y="0" width="68" height="70" rx="8" fill="#9aa5a9"/><path d="M86 24h40" stroke="#4a4f52" stroke-width="7" stroke-linecap="round"/>
    <circle cx="37" cy="40" r="18" class="glow" fill="#ffcf3a" data-id="glow"/><rect x="31" y="33" width="12" height="15" rx="2" fill="#5d5636" data-id="led"/>
    <rect x="170" y="33" width="12" height="15" rx="2" fill="#6fe08a"/>
    <circle cx="139" cy="113" r="20" class="glow" data-id="rgb-glow"/><rect x="130" y="104" width="18" height="18" rx="3" fill="#e8ebe8"/><circle cx="139" cy="113" r="6" fill="#c9cfcc" data-id="rgb"/>${text(139, 138, 'RGB', small)}
    ${press({ action: 'restart' }, 'Button RESET: restart the board', '<rect x="78" y="122" width="34" height="30" rx="3" fill="#d7dddd" stroke="#8d989c"/><circle cx="95" cy="137" r="9" fill="#f7f9f8" stroke="#8d989c"/>')}${text(95, 170, 'RESET', small)}
    ${text(middle, 214, 'Nano', { class: 'part-text light board-name' })}${text(middle, 238, 'R4', { class: 'part-text light strong' })}
    ${legs}<rect x="74" y="290" width="64" height="64" rx="3" fill="#15191c"/>${text(middle, 318, 'RA4M1', { class: 'part-text light small strong' })}${text(middle, 340, 'simulated', small)}
    <rect x="89" y="446" width="34" height="50" rx="3" fill="#eef1ee" stroke="#8d989c"/><path d="M95 456h14M95 466h14M95 476h14M95 486h14" stroke="#9aa5a9" stroke-width="3"/>`,
  notes: [
    'HIGH is 5 V. A part that works with 3.3 V only can break at these pins.',
    'LED_BUILTIN is not D13 here: it is pin 22, the yellow light next to the USB socket.',
    'The RGB light is three lights: LEDR, LEDG and LEDB. Each one is on at LOW.',
    'Serial goes to the USB socket. Serial1 is the serial port at the pins D0 (RX) and D1 (TX).',
    'SDA1, SCL1 and the Qwiic socket are a second I2C bus (Wire1). They work with 3.3 V only.',
    'A pin can give 8 mA at most: put a large resistor in front of every LED.'
  ]
};
