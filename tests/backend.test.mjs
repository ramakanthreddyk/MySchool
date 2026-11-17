import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {createApp} from '../backend/app.mjs';
import {config} from '../backend/config.mjs';
test('Configuration rejects missing/invalid DB URLs and ports without leaking credentials',()=>{
 assert.throws(()=>config({}),/DATABASE_URL is required/);
 assert.throws(()=>config({DATABASE_URL:'https://secret:password@example.test'}),/unsupported protocol/);
 assert.throws(()=>config({DATABASE_URL:'postgres://localhost/db',PORT:'abc'}),/Invalid port/);
 assert.equal(config({DATABASE_URL:'postgres://localhost/db'}).port,3000);
});
test('HTTP readiness, database failure, CORS and private routes fail closed',async()=>{
 const names=fs.readdirSync(new URL('../database/migrations/',import.meta.url)).filter(name=>/^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort();
 let healthy=true,missingLatest=false;const server=createApp({pool:{query:async()=>{if(!healthy)throw Error('secret database URL');return{rows:(missingLatest?names.slice(0,-1):names).map(name=>({name,checksum:crypto.createHash('sha256').update(fs.readFileSync(new URL('../database/migrations/'+name,import.meta.url),'utf8')).digest('hex')}))};}},webOrigin:'http://localhost:5173'});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 try{
  const live=await fetch(base+'/health/live');assert.equal(live.status,200);
  const ready=await fetch(base+'/health/ready',{headers:{Origin:'http://localhost:5173'}});assert.equal(ready.status,200);assert.equal(ready.headers.get('Access-Control-Allow-Origin'),'http://localhost:5173');
  missingLatest=true;assert.equal((await fetch(base+'/health/ready')).status,503);missingLatest=false;
  const forbiddenOrigin=await fetch(base+'/health/ready',{headers:{Origin:'https://evil.test'}});assert.equal(forbiddenOrigin.headers.get('Access-Control-Allow-Origin'),null);
  healthy=false;const failed=await fetch(base+'/health/ready');assert.equal(failed.status,503);assert.equal((await failed.text()).includes('secret'),false);
  assert.equal((await fetch(base+'/api/v1/me')).status,401);
  assert.equal((await fetch(base+'/health/live',{method:'POST'})).status,405);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
