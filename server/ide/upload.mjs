// The Arduino IDE starts this program when you press "Upload" for a simulated board, see server/real/platform.mjs.
//   node upload.mjs rfc2217://127.0.0.1:8090 FOLDER-WITH-THE-FIRMWARE NAME-OF-THE-SKETCH BOARD
import { pieces, upload } from './loader.mjs';
import { boardAt, files, sendProgram } from './program.mjs';

const [address = '', folder, name, board = 'devkit-v1'] = process.argv.slice(2), began = Date.now(), say = text => console.log(text);
try {
  if (!address.startsWith('rfc2217://')) throw new Error(`${address || 'This port'} is not a simulated board. For a real board, choose its name without "(simulated)" in the list of boards. For the simulated one, choose its port under Tools > Port.`);
  const esp = board === 'devkit-v1', made = esp ? pieces(folder, name) : files(folder, name), there = await boardAt(address);
  if (there !== board) throw new Error(`This sketch was built for the board "${board}", but the simulator shows the board "${there}" at this port. Choose the board of the simulator in the list of boards, then the sketch fits.`);
  if (esp) await upload(address, made, say); else await sendProgram(address, board, made, say);
  console.log(`It took ${((Date.now() - began) / 1000).toFixed(1)} seconds.`);
} catch (e) {
  console.error(e.code === 'ECONNREFUSED' ? 'The port of the simulated board is closed. Start the simulator, and switch on the port of the board there.' : e.message);
  process.exitCode = 1;
}
