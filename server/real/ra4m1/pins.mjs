// The three boards with a RA4M1: which pin of the chip is at which number of Arduino, from the variants of the package arduino:renesas_uno.
// "301" is the pin P301: port 3, bit 1. A pin without a number for the circuit is not in the list "reach".
const at = text => text.trim().split(/\s+/).map(p => p[0] << 4 | +p.slice(1));
const count = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const BOARDS = {
  // 21: the switch for the USB socket. 22 to 25: the serial ports to the ESP32-S3. 26, 27: the Qwiic socket. 28 to 38: the matrix of lights
  unor4wifi: {
    pins: at('301 302 104 105 106 107 111 112 304 303 103 411 410 102 014 000 001 002 101 100 500 408 109 110 501 502 400 401 003 004 011 012 013 015 204 205 206 212 213'),
    reach: [...count(0, 19), 26, 27], light: 13, matrix: true, usb: false, monitor: 9, modem: 1
  },
  // 21, 22: the lights TX and RX
  minima: { pins: at('301 302 105 104 103 102 106 107 304 303 112 109 110 111 014 000 001 002 101 100 500 012 013 501 502 108 300'), reach: [...count(0, 19), 21, 22], light: 13, usb: true },
  // 20, 21: A6 and A7. 22: the yellow light. 23 to 25: red, green and blue, on when the pin is LOW. 26, 27: the pads SCL1 and SDA1
  nanor4: { pins: at('301 302 105 104 103 102 106 107 304 303 112 109 110 111 014 000 001 002 101 100 004 003 204 409 410 411 400 401 500'), reach: count(0, 27), light: 22, usb: true }
};
