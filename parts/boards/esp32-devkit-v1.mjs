import { text } from '../shared.mjs';
// DOIT ESP32 DEVKIT V1 with 30 pins, antenna at the top. Names as printed on the board. A project that chooses no board has this one.
const width = 250;
export default {
  name: 'ESP32 DevKit V1', inShort: 'The usual board of the examples.', maker: 'many makers', chip: 'esp32', arduino: 'esp32doit-devkit-v1', macro: 'ESP32_DEV', flash: 4, slowFlash: true, psram: 0,
  left: 'EN VP=36 VN=39 D34=34 D35=35 D32=32 D33=33 D25=25 D26=26 D27=27 D14=14 D12=12 D13=13 GND.1 VIN',
  right: 'D23=23 D22=22 TX0=1 RX0=3 D21=21 D19=19 D18=18 D5=5 TX2=17 RX2=16 D4=4 D2=2 D15=15 GND.2 3V3',
  hidden: { D0: { gpio: 0, x: 162, y: 402 } },   // only the BOOT button is on this pin
  names: `TX=1 RX=3 SDA=21 SCL=22 SS=5 MOSI=23 MISO=19 SCK=18 A0=36 A3=39 A4=32 A5=33 A6=34 A7=35 A10=4 A11=0 A12=2 A13=15 A14=13 A15=12 A16=14 A17=27 A18=25 A19=26
    DAC1=25 DAC2=26 T0=4 T1=0 T2=2 T3=15 T4=13 T5=12 T6=14 T7=27 T8=33 T9=32`,
  led: { gpio: 2, on: 1, volts: 2.7, ohms: 1000, full: 0.55, colors: ['#21466f', '#8fc1ff'] }, boot: 0,
  width, height: 482, top: 62,
  draw: () => `<rect x="6" y="14" width="${width - 12}" height="462" rx="12" fill="#17262e"/>
    <rect x="62" y="0" width="126" height="150" rx="4" fill="#0f191f"/><path d="M76 34V12h20v18h16V12h20v18h16V12h22v22" fill="none" stroke="#c8a951" stroke-width="4"/>
    <rect x="68" y="42" width="114" height="104" rx="3" fill="#c3cacc"/><rect x="72" y="46" width="106" height="96" rx="2" fill="#d7dddd"/>${text(125, 92, 'ESP32', { class: 'part-text board-name' })}${text(125, 114, 'simulated', { class: 'part-text small' })}
    <rect x="98" y="238" width="54" height="54" rx="3" fill="#0b1216" transform="rotate(45 125 265)"/>
    <circle cx="104" cy="336" r="6" fill="#e5322d"/>${text(104, 358, 'power', { class: 'part-text light small' })}<circle cx="146" cy="336" r="20" class="glow" fill="#3f8cff" data-id="glow"/><circle cx="146" cy="336" r="6" fill="#21466f" data-id="led"/>${text(146, 358, 'D2', { class: 'part-text light small' })}
    <g data-action="restart" role="button" tabindex="0" aria-label="EN button: restart the board"><rect x="72" y="386" width="32" height="32" rx="4" fill="#c3cacc"/><circle cx="88" cy="402" r="9" fill="#2c3438"/></g>${text(88, 436, 'EN', { class: 'part-text light small' })}
    <g data-hold="boot" role="button" tabindex="0" aria-label="BOOT button: press"><rect x="146" y="386" width="32" height="32" rx="4" fill="#c3cacc"/><circle cx="162" cy="402" r="9" fill="#2c3438"/></g>${text(162, 436, 'BOOT', { class: 'part-text light small' })}
    <rect x="100" y="446" width="50" height="34" rx="4" fill="#c3cacc"/>`
};
