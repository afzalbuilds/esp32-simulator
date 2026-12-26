// Runs the cloud example with your own keys and the real Arduino Cloud, and says what the server answers.
//   npm run check-cloud
// Without your keys the server must refuse the login. That is a good result too: name, encryption and MQTT work.
import { root } from '../server/build.mjs';
import { open } from '../server/http.mjs';
import { loadSecrets, prepareSecrets } from '../server/secrets.mjs';
import { Session } from '../server/session.mjs';

await prepareSecrets();
const project = await open('examples', '14-arduino-cloud'), own = (await loadSecrets('check-cloud')).ready, s = new Session('check-cloud', 'check-cloud');
let log = '';
s.on('event', e => { if (e.type === 'serial') { log += e.text; process.stdout.write(e.text); } });
s.setCircuit(project.circuit);
const built = await s.run(project.files);
if (!built.ok) { console.error(built.missingLibraries?.length ? `A library is missing: ${built.missingLibraries.join(', ')}. See ${root}/docs/USE.md.` : built.errors.map(e => `${e.file}:${e.line} ${e.text}`).join('\n')); process.exit(1); }
const end = Date.now() + 60000, yes = 'Connected to Arduino IoT Cloud', no = 'Error: 5';
while (Date.now() < end && !log.includes(yes) && !log.includes(no)) await new Promise(r => setTimeout(r, 100));
s.close();
const inside = log.includes(yes), refused = log.includes(no);
console.log(`\n${inside ? 'ok      The login works.' : refused && !own ? 'ok      The server answered. It refused the login, because your keys are not in secrets/arduino_secrets.h yet.'
  : refused ? 'FAILED  The server refused the login (Error: 5). Compare the device ID and the secret key in secrets/arduino_secrets.h.' : 'FAILED  No answer from the server within one minute.'}`);
process.exit(inside || (refused && !own) ? 0 : 1);
