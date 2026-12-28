// The Arduino IDE starts this program when you press "Upload" for a simulated board, see server/real/platform.mjs.
//   node upload.mjs rfc2217://127.0.0.1:8090 FOLDER-WITH-THE-FIRMWARE NAME-OF-THE-SKETCH
import { pieces, upload } from './loader.mjs';

const [address = '', folder, name] = process.argv.slice(2), began = Date.now();
try {
  if (!address.startsWith('rfc2217://')) throw new Error(`${address || 'This port'} is not a simulated board. For a real board, choose "DOIT ESP32 DEVKIT V1" in the list of boards. For the simulated one, choose its port under Tools > Port.`);
  await upload(address, pieces(folder, name), text => console.log(text));
  console.log(`It took ${((Date.now() - began) / 1000).toFixed(1)} seconds.`);
} catch (e) {
  console.error(e.code === 'ECONNREFUSED' ? 'The port of the simulated board is closed. Start the simulator, and switch on the port of the board there.' : e.message);
  process.exitCode = 1;
}
