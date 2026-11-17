import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {workerRole,workerSettings} from '../backend/jobs/config.mjs';
test('Worker configuration requires separate role, same database and a valid audit key',()=>{
 assert.equal(workerRole({}),undefined);
 assert.throws(()=>workerSettings({}),/WORKER_DATABASE_URL/);
 const env={DATABASE_URL:'postgres://web:private@db.test/school',WORKER_DATABASE_URL:'postgres://worker:private@db.test/school',AUDIT_HMAC_KEY:crypto.randomBytes(32).toString('base64')};
 assert.equal(workerSettings(env).workerRole,'worker');
 assert.throws(()=>workerSettings({...env,WORKER_DATABASE_URL:'postgres://worker:private@other.test/school'}),/same database/);
 assert.throws(()=>workerSettings({...env,WORKER_DATABASE_URL:'postgres://worker:private@db.test/other'}),/same database/);
 assert.throws(()=>workerSettings({...env,AUDIT_HMAC_KEY:'bad-key'}),/Audit key/);
 assert.throws(()=>workerSettings({...env,WORKER_DATABASE_URL:'postgres://bad%00role:private@db.test/school'}),/role name/);
});
