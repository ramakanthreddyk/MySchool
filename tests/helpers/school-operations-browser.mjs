import net from 'node:net';
import {tenantA} from './auth-fixture.mjs';
import {workspacePath} from '../../frontend/workspace-routing.js';

/** Keep isolated browser services on their own loopback port. */
export async function freePort(){const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));return port;}

/** Select the fixture's school explicitly when the account can see several schools. */
export async function openFixtureSchool(page,origin,school){
 const path=workspacePath(tenantA,{view:'staff',schoolId:school});
 await page.goto(origin+path);
 await page.getByRole('region',{name:'School operations for Placement school',exact:true}).waitFor();
}
