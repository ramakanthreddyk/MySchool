import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {sourceManifest,assertUnchanged} from './source-manifest.mjs';
// Records actual partial evidence only. Independent review/completion stays separate.
const [label,reviewer,...ids]=process.argv.slice(2);
if(!/^[a-z0-9-]+$/.test(label||'')||!reviewer||!ids.length)throw Error('Usage: node scripts/record-checkpoint.mjs <label> <reviewer> <task IDs...>');
const initialPlan=JSON.parse(fs.readFileSync('planning/contracts/implementation-tasks.json'));
if(new Set(ids).size!==ids.length)throw Error('Duplicate task IDs');
const taskSpecs={};for(const id of ids){const task=initialPlan.tasks.find(t=>t.id===id);if(!task)throw Error('Unknown task '+id);taskSpecs[id]=task.spec_hash;}
const initialSources=sourceManifest();
const dir='planning/brain/evidence';fs.mkdirSync(dir,{recursive:true});
if(fs.readdirSync(dir).some(n=>n.startsWith(label+'-')))throw Error('Checkpoint label already used; choose a new label to preserve prior artifacts');
const artifacts=[];
function run(name,args){const result=spawnSync(process.execPath,args,{encoding:'utf8'}),file=dir+'/'+label+'-'+name+'.txt';fs.writeFileSync(file,(result.stdout||'')+(result.stderr||''));artifacts.push(file);if(result.status!==0)throw Error(name+' failed; artifact retained and no passing evidence recorded');return result.stdout;}
const unitFiles=fs.readdirSync('tests').filter(n=>n.endsWith('.test.mjs')).map(n=>'tests/'+n);
run('tests',['--test','--test-concurrency=1',...unitFiles]);
run('browser',['--test','--test-concurrency=1',...fs.readdirSync('tests/browser').filter(n=>n.endsWith('.test.mjs')).map(n=>'tests/browser/'+n)]);
run('openapi',['scripts/parse-contract.mjs']);
run('contracts',['planning/contracts/Validate-Implementation-Contracts.cjs']);
run('plan',['planning/contracts/Validate-Delivery-Plan.cjs']);
run('plan-negative',['planning/contracts/Test-Delivery-Validation.cjs']);
const sources=sourceManifest();assertUnchanged(initialSources,sources);
const buildId=crypto.createHash('sha256').update(JSON.stringify(sources)).digest('hex'),manifest=dir+'/'+label+'-build.json';
fs.writeFileSync(manifest,JSON.stringify({build_id:buildId,sources,review:reviewer,environment:'Node/PGlite, real SDK with signed-token fixture, headless Chrome desktop/phone; external DB/provider acceptance pending'},null,2)+'\n');artifacts.push(manifest);
for(const scenario of ['login','setup','calendar','activation','students','guardians','guardian-links'])for(const kind of ['desktop','phone']){const target=dir+'/'+label+'-'+scenario+'-'+kind+'.png';fs.copyFileSync(dir+'/'+scenario+'-'+kind+'.png',target,fs.constants.COPYFILE_EXCL);artifacts.push(target);}
const plan=JSON.parse(fs.readFileSync('planning/contracts/implementation-tasks.json'));
for(const id of ids)if(plan.tasks.find(t=>t.id===id)?.spec_hash!==taskSpecs[id])throw Error('Task specification changed during verification: '+id);
const hashes=Object.fromEntries(['access-runtime.json','auth-web.json','implementation-schema.json','openapi.json','route-guards.json','field-policy.json'].map(n=>[n,crypto.createHash('sha256').update(fs.readFileSync('planning/contracts/'+n)).digest('hex')]));
for(const id of ids){const task=plan.tasks.find(t=>t.id===id);if(!task)throw Error('Unknown task '+id);const scenarios=[label+'-unit-tests',label+'-browser-fixture','independent-openapi-parser'];const record={task_id:id,task_spec_hash:task.spec_hash,contract_hashes:hashes,build_id:buildId,environment:'Isolated PostgreSQL/HTTP/signed OIDC fixture and Chrome desktop/360px phone',scenario_ids:scenarios,expected:'Relevant partial foundation/identity/setup tests pass; no claim of full task acceptance',actual:'Automated suites and browser scenarios pass. Real provider/external DB, MFA/recovery, later feature coverage and independent review remain pending.',artifact_links:artifacts,coverage:{scenario_ids:scenarios},result:'pass',reviewed_by:reviewer,reviewed_at:new Date().toISOString()};const file=dir+'/'+label+'-'+id.replaceAll('.','_')+'.json';fs.writeFileSync(file,JSON.stringify(record,null,2)+'\n');const result=spawnSync(process.execPath,['planning/contracts/Record-Evaluation.cjs',file],{encoding:'utf8'});if(result.status!==0)throw Error(result.stderr);process.stdout.write(result.stdout);}
console.log('Partial checkpoint recorded. Refresh derived contracts, review snapshot delta and update HANDOFF/CHANGELOG; no task automatically completed.');
