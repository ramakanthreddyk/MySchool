import {test} from 'node:test';
import assert from 'node:assert/strict';
import {passwordOnly} from '../backend/auth/staging-mode.mjs';
test('Password-only mode is restricted to the staging application and expires automatically',()=>{
 const settings={localEnabled:true,webOrigin:'https://myschool-staging.vercel.app'};
 const env={RAILWAY_PROJECT_NAME:'MySchool-staging',RAILWAY_SERVICE_NAME:'myschool-api',RAILWAY_ENVIRONMENT_NAME:'production'};
 const now=Date.parse('2026-12-23T00:00:00Z');
 assert.equal(passwordOnly(settings,env,now),true);
 for(const key of Object.keys(env))assert.equal(passwordOnly(settings,{...env,[key]:'other'},now),false);
 assert.equal(passwordOnly({...settings,webOrigin:'https://example.test'},env,now),false);
 assert.equal(passwordOnly(settings,env,Date.parse('2026-12-29T12:20:00Z')),false);
 assert.equal(passwordOnly(settings,env,Date.parse('2026-12-21T00:00:00Z')),false);
});
