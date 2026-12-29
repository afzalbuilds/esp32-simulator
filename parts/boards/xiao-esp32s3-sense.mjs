import { text } from '../shared.mjs';
import { antenna, xiao } from './xiao.mjs';
import { s3 } from './xiao-esp32s3.mjs';
// The XIAO ESP32S3 with a second small board on top: camera, microphone and a slot for a memory card. Same pins, same name in the Arduino IDE.
// Its pins and its picture: "XIAO ESP32-S3 Sense front pinout" on https://wiki.seeedstudio.com/xiao_esp32s3_getting_started/, and https://wiki.seeedstudio.com/xiao_esp32s3_sense_filesystem/.
// The camera is not simulated.
const small = { class: 'part-text light small' };
const cover = names => `<rect x="60" y="86" width="78" height="164" rx="6" fill="#27323a"/><circle cx="100" cy="109" r="19" fill="#0b0e10"/><circle cx="100" cy="109" r="13" fill="#2b3f56"/><circle cx="100" cy="109" r="6" fill="#0b0e10"/><circle cx="95" cy="104" r="3" fill="#fff9"/>
      <rect x="65" y="134" width="68" height="28" rx="3" fill="#c3cacc"/>${text(99, 153, 'microSD', { class: 'part-text small' })}<rect x="66" y="169" width="26" height="20" rx="3" fill="#0b0e10"/><circle cx="75" cy="175" r="3" fill="#c8a951"/>${text(98, 184, 'mic', { ...small, anchor: 'start' })}
      ${names(216, ' light')}`;
export default {
  ...xiao({ word: 'S3 Sense', buttons: 'top', led: '#ff9a2e', more: antenna(34, 258), cover }), ...s3, name: 'XIAO ESP32S3 Sense', inShort: 'With a card slot and a microphone. The camera is not simulated.',
  hidden: { ...s3.hidden, D11: { gpio: 42, x: 77, y: 180 }, D12: { gpio: 41, x: 77, y: 180 } }, above: 172,
  carries: [{ id: 'card', type: 'sd', pins: { cs: 'LED', sck: 'D8', miso: 'D9', mosi: 'D10', vcc: '3V3', gnd: 'GND' } }, { id: 'mic', type: 'pdm-microphone', above: 'translate(12 0)', pins: { clk: 'D11', data: 'D12' } }],
  notes: ['It has a slot for a memory card: SD.begin(21). The card uses D8, D9 and D10. Its CS pin is also the light LED_BUILTIN, so do not use the light together with the card.',
    'It has a microphone (PDM): I2S.setPinsPdmRx(42, 41), then I2S.begin(I2S_MODE_PDM_RX, 16000, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO) with the library ESP_I2S.h.', 'The camera is not simulated.']
};
