import {readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {test} from '@playwright/test';
import {runAcademicReleaseGate} from '../helpers/academic-release-gate.mjs';

/** Include the same regression in the native report with its Playwright failure artifacts. */
async function reportAcademicReleaseGate({},testInfo){
 try{
  await runAcademicReleaseGate();
 }catch(error){
  if(error.artifactDirectory){
   for(const file of await readdir(error.artifactDirectory)){
    const trace=file.endsWith('.zip');
    await testInfo.attach(trace?'trace':file,{path:join(error.artifactDirectory,file),contentType:trace?'application/zip':'image/png'});
   }
  }
  throw error;
 }
}

test('Academic release gate shares one Student across Platform, School Admin, Teacher and Parent',reportAcademicReleaseGate);
