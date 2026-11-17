// Isolated disposable preview only. Uses PGlite and signed test infrastructure;
// never loads .env/runtime or connects to the configured Railway database.
import {spawn} from 'node:child_process';
import {localFixture} from '../../../tests/helpers/local-auth-fixture.mjs';
import {tenantA} from '../../../tests/helpers/auth-fixture.mjs';
import {waitForWeb} from '../../../tests/helpers/web-fixture.mjs';
const origin='http://127.0.0.1:5180';
const fixture=await localFixture({webOrigin:origin});
await fixture.admin(db=>db.query('UPDATE app.organisations SET name=$1 WHERE id=$2',['Northfield School (demo)',tenantA]));
const web=spawn(process.execPath,['frontend/server.mjs'],{cwd:new URL('../../../',import.meta.url),env:{...process.env,WEB_PORT:'5180',WEB_HOST:'127.0.0.1',BACKEND_URL:fixture.base},stdio:['ignore','pipe','pipe']});
let webError='';web.stderr.on('data',chunk=>{webError+=String(chunk).slice(0,1000);});
try{await waitForWeb(web,origin,fixture.base);}catch(error){web.kill();await fixture.close();throw Error('Isolated preview could not start: '+error.message+(webError?' / '+webError:''));}
// This process is opened in the user's visible terminal with no redirected log.
// Generated test passwords are shown there only, never saved to an artifact.
console.clear();console.log('MySchool — isolated password preview');
console.log('Open: '+origin);
console.log('Username: '+fixture.login);
console.log('Temporary password: '+fixture.temporary);
console.log('Replace the temporary password on first use. Data is disposable and disappears when this terminal closes.');
console.log('This preview grants no school-admin authority. Railway and the existing local service are untouched.');
console.log('Northfield School is sample access for testing navigation; platform and school administrator accounts are separate.');
let stopping=false;
async function stop(){if(stopping)return;stopping=true;web.kill();await fixture.close();process.exitCode=0;}
process.once('SIGINT',stop);process.once('SIGTERM',stop);
