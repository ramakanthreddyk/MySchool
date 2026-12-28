import {tenantA} from './auth-fixture.mjs';
import {workspacePath} from '../../frontend/workspace-routing.js';

/** Select the fixture's school explicitly when the account can see several schools. */
export async function openFixtureSchool(page,origin,school,schoolName='Placement school'){
 const path=workspacePath(tenantA,{view:'staff',schoolId:school});
 await page.goto(origin+path);
 await page.getByRole('region',{name:'School operations for '+schoolName,exact:true}).waitFor();
}
