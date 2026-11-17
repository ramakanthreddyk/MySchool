// Record real reviewed evidence later. Never fabricate outcomes or approve a dependency automatically.
const fs=require('fs'),path=require('path'),crypto=require('crypto');const root=__dirname;
const read=n=>JSON.parse(fs.readFileSync(path.join(root,n),'utf8').replace(/^\uFEFF/,''));
if(!process.argv[2])throw Error('Usage: node Record-Evaluation.cjs <reviewed-evidence.json> [--complete]');
const record=JSON.parse(fs.readFileSync(path.resolve(process.argv[2]),'utf8').replace(/^\uFEFF/,''));
const plan=read('implementation-tasks.json'),registry=read('evidence-register.json'),inventory=read('schema-review-inventory.json'),operations=read('operations.json');
const task=plan.tasks.find(t=>t.id===record.task_id);if(!task)throw Error('Unknown task '+record.task_id);
for(const k of ['build_id','environment','expected','actual','reviewed_by','reviewed_at'])if(typeof record[k]!=='string'||!record[k].trim())throw Error('Missing evidence '+k);
for(const k of ['scenario_ids','artifact_links'])if(!Array.isArray(record[k])||!record[k].length)throw Error('Missing evidence '+k);
if(!['pass','fail','blocked'].includes(record.result))throw Error('Invalid evidence result');
if(!Number.isFinite(Date.parse(record.reviewed_at))||!record.reviewed_at.endsWith('Z'))throw Error('reviewed_at must be an actual UTC timestamp');
if(record.task_spec_hash!==task.spec_hash)throw Error('Evidence does not match current task specification');
if(!record.contract_hashes||!Object.keys(record.contract_hashes).length)throw Error('Contract hashes required');
const canonicalFiles=new Set(['access-runtime.json','auth-web.json','implementation-schema.json','openapi.json','operations.json','modules-ui.json','route-guards.json','rbac-matrix.json','field-policy.json','payload-registry.json','events.json','workflow-contracts.json']);
for(const name of Object.keys(record.contract_hashes))if(!canonicalFiles.has(name))throw Error('Hash only stable canonical contract files, not progress/evidence/derived status files: '+name);
for(const[name,digest]of Object.entries(record.contract_hashes)){if(path.basename(name)!==name)throw Error('Contract hash must use local contract filename');const actual=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex');if(actual!==digest)throw Error('Stale contract evidence '+name);}
if(process.argv.includes('--complete')){
 if(record.result!=='pass')throw Error('Cannot complete from nonpassing evidence');
 for(const d of task.depends_on)if(plan.tasks.find(t=>t.id===d)?.status!=='done')throw Error('Unfinished dependency '+d);
 const cover=record.coverage||{};const includes=(key,required)=>{const missing=required.filter(id=>!cover[key]?.includes(id));if(missing.length)throw Error('Uncovered '+key+': '+missing.join(','));};
 const mustHash=task.id.startsWith('DB.')?['implementation-schema.json','field-policy.json']:task.id.startsWith('API.')?['openapi.json','rbac-matrix.json','route-guards.json']:task.id.startsWith('UI.')?['modules-ui.json','route-guards.json']:task.id.startsWith('E2E.')?['implementation-schema.json','openapi.json','modules-ui.json','route-guards.json']:['implementation-schema.json','openapi.json','route-guards.json'];
 for(const name of mustHash)if(!record.contract_hashes[name])throw Error('Missing required contract hash '+name);
 if(task.id.startsWith('DB.')){const table=task.id.slice(3);includes('column_ids',inventory.columns.filter(c=>c.table===table).map(c=>c.id));includes('relation_ids',inventory.relations.filter(r=>r.source_table===table).map(r=>r.id));includes('logical_reference_ids',inventory.logical_references.filter(r=>r.task===task.id).map(r=>r.id));}
 if(task.id.startsWith('API.')){const op=operations.operations.find(o=>'API.'+o.id===task.id);includes('api_cases',op.evaluation);includes('guards',op.guards);}
 if(task.id.startsWith('UI.')){const routes=read('route-guards.json');const r=routes.routes.find(r=>'UI.'+r.id===task.id);includes('operation_ids',r.operations);includes('guards',r.guards);}
 if(task.id.startsWith('E2E.')){const flows=read('end-to-end-flows.json');const f=flows.features.find(f=>f.task===task.id);includes('operation_ids',f.operations);includes('scenario_ids',[f.acceptance_case,...f.login_prefix]);}
 task.status='done';task.completed_at=record.reviewed_at;task.reviewed_by=record.reviewed_by;
}else if(record.result==='fail'||record.result==='blocked'){if(task.status==='done'){task.previous_status='done';task.status='needs_review';task.completed_at=null;}else task.status=record.result==='blocked'?'blocked':'in_progress';task.change_reason='Latest reviewed evidence is '+record.result;}
else if(task.status==='planned')task.status='in_progress';
record.id=record.id||crypto.randomUUID();if(registry.records.some(r=>r.id===record.id))throw Error('Duplicate evidence ID');
registry.records.push(record);task.evidence.push(record.id);
// Each destination is fixed under the contracts directory; review validation ran before any write.
for(const[name,value]of [['evidence-register.json',registry],['implementation-tasks.json',plan]]){
 const target=path.join(root,name),tmp=target+'.new';fs.writeFileSync(tmp,JSON.stringify(value,null,2)+'\n');
 // Windows scanners/indexers can briefly hold a destination open. Preserve the
 // previous file and retry the atomic rename; never truncate it as a fallback.
 for(let attempt=0;;attempt++){try{fs.renameSync(tmp,target);break;}catch(error){if(!['EPERM','EBUSY','EACCES'].includes(error.code)||attempt===7)throw error;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,50*(attempt+1));}}
}
console.log(`Recorded ${record.result} evidence for ${task.id}; task ${task.status}. Regenerate contracts to refresh derived status cards, then run validators.`);
