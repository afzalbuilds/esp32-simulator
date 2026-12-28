import { text } from '../shared.mjs';
import { antenna, xiao } from './xiao.mjs';
import { s3 } from './xiao-esp32s3.mjs';
// The XIAO ESP32S3 with a second small board on top: camera, microphone and a slot for a memory card. Same pins, same name in the Arduino IDE.
// Pins of the card: https://wiki.seeedstudio.com/xiao_esp32s3_sense_filesystem/. The camera and the microphone are not simulated.
const cover = names => `<rect x="58" y="86" width="84" height="164" rx="6" fill="#27323a"/><circle cx="100" cy="122" r="25" fill="#0b0e10"/><circle cx="100" cy="122" r="17" fill="#2b3f56"/><circle cx="100" cy="122" r="8" fill="#0b0e10"/><circle cx="94" cy="115" r="4" fill="#fff9"/>
      ${names(172, ' light')}<rect x="66" y="206" width="68" height="38" rx="3" fill="#c3cacc"/>${text(100, 230, 'microSD', { class: 'part-text small' })}`;
export default {
  ...xiao({ word: 'S3 Sense', buttons: 'top', led: '#ff9a2e', more: antenna(34, 258), cover }), ...s3, name: 'XIAO ESP32S3 Sense',
  carries: [{ id: 'card', type: 'sd', pins: { cs: 'LED', sck: 'D8', miso: 'D9', mosi: 'D10', vcc: '3V3', gnd: 'GND' } }],
  notes: ['It has a slot for a memory card: SD.begin(21). The card uses D8, D9 and D10. Its CS pin is also the light LED_BUILTIN, so do not use the light together with the card.', 'The camera and the microphone are not simulated. D11 and D12 belong to the microphone.']
};
