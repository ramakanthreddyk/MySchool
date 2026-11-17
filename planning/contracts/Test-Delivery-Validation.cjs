// Negative tests use in-memory fixtures only. They never change real progress/evidence files.
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('crypto');const root=__dirname;
const source=fs.readFileSync(path.join(root,'Validate-Delivery-Plan.cjs'),'utf8');
const originals=Object.fromEntries(fs.readdirSync(root).filter(n=>n.endsWith('.json')).map(n=>[n,fs.readFileSync(path.join(root,n),'utf8')]));
function fixtureRun(mutate){const data=Object.fromEntries(Object.entries(originals).map(([n,s])=>[n,JSON.parse(s.replace(/^\uFEFF/,''))]));mutate?.(data);const output=[],proc={exitCode:0};const virtualFs={readFileSync:p=>JSON.stringify(data[path.basename(p)]),existsSync:p=>!!data[path.basename(p)]};vm.runInNewContext(source,{require:n=>n==='fs'?virtualFs:n==='path'?path:n==='crypto'?crypto:require(n),__dirname:root,process:proc,console:{log:s=>output.push(s),error:s=>output.push(s)}},{timeout:10000});return{code:proc.exitCode||0,output};}
const cases=[
 ['Valid current plan',null,0],
 ['Missing column evaluation card',d=>d['schema-review-inventory.json'].columns.pop(),1],
 ['Wrong-tenant FK omission',d=>{const f=d['implementation-schema.json'].tables.find(t=>t.name==='enrolments').foreign_keys.find(f=>f.referenced_table==='students');f.columns=['student_id'];f.referenced_columns=['id'];},1],
 ['Duplicate API identity',d=>d['operations.json'].operations.push({...d['operations.json'].operations[0]}),1],
 ['Salary granted to accountant',d=>d['operations.json'].permissions.find(p=>p.key.endsWith('.salary')).roles.push('accountant'),1],
 ['Forged actor input',d=>d['openapi.json'].components.schemas.studentsCreate.properties.accepted_by_user_id={type:'string',format:'uuid'},1],
 ['Missing API consumer',d=>d['operations.json'].operations[0].consumers=[],1],
 ['Missing API guard',d=>d['operations.json'].operations[0].guards=[],1],
 ['Platform screen under school URL',d=>d['modules-ui.json'].screens.find(s=>s.area==='platform').route='/schools/:schoolId/plan-versions',1],
 ['Task dependency cycle',d=>d['implementation-tasks.json'].tasks.find(t=>t.id==='BASE.contracts').depends_on.push('BASE.release'),1],
 ['Done without runtime evidence',d=>{const t=d['implementation-tasks.json'].tasks.find(t=>t.id==='BASE.contracts');t.status='done';t.reviewed_by='fixture';t.completed_at='2026-10-13T09:00:00Z';},1],
 ['Missing login branch',d=>d['end-to-end-flows.json'].login_steps.pop(),1],
 ['Activation missing evidence dependency',d=>{const t=d['implementation-tasks.json'].tasks.find(t=>t.id==='API.schools_activate');t.depends_on=t.depends_on.filter(id=>id!=='BASE.objects');},1],
 ['Activation workflow missing owner rule',d=>{const w=d['workflow-contracts.json'].contracts.find(w=>w.operation==='academic_years_activate');w.preconditions.pop();},1],
 ['Activation schedule owner missing from contract',d=>{const o=d['operations.json'].operations.find(o=>o.id==='schools_activate');o.implementation_prerequisites.tables=o.implementation_prerequisites.tables.filter(t=>t!=='job_runs');},1],
 ['Student personal permission removed',d=>d['operations.json'].permissions=d['operations.json'].permissions.filter(p=>p.key!=='students.view.personal'),1],
 ['Student identity field declassified',d=>d['implementation-schema.json'].tables.find(t=>t.name==='students').columns.find(c=>c.name==='gender_code').classification='internal',1],
 ['Student write policy dependency removed',d=>{const t=d['implementation-tasks.json'].tasks.find(t=>t.id==='API.students_create');t.depends_on=t.depends_on.filter(id=>id!=='DB.policy_bindings');},1],
 ['Guardian contact value declassified',d=>d['implementation-schema.json'].tables.find(t=>t.name==='guardian_contacts').columns.find(c=>c.name==='value').classification='internal',1],
 ['Guardian personal permission removed',d=>d['operations.json'].permissions=d['operations.json'].permissions.filter(p=>p.key!=='guardian_contacts.view.personal'),1],
 ['Guardian grant missing verified account owner',d=>{const t=d['implementation-tasks.json'].tasks.find(t=>t.id==='API.guardian_access_grants_grant');t.depends_on=t.depends_on.filter(id=>id!=='DB.guardian_user_bindings');},1],
 ['Guardian grant missing selected source version',d=>{const model=d['openapi.json'].components.schemas.guardian_access_grants_grantInput;model.required=model.required.filter(k=>k!=='guardian_binding_version');},1],
 ['Portal child discovery missing current purpose source',d=>{const t=d['implementation-tasks.json'].tasks.find(t=>t.id==='API.portal_children');t.depends_on=t.depends_on.filter(id=>id!=='DB.guardian_access_grants');},1],
 ['Shared guardian route falsely school-owned',d=>{const s=d['modules-ui.json'].screens.find(s=>s.id==='F03.guardians');s.area='school';s.route='/tenants/:tenantId/schools/:schoolId/guardians';},1],
 ['Unbounded guardian collection',d=>d['openapi.json'].components.schemas.guardiansCreate.properties.children.properties.guardian_contacts.maxItems=500,1],
 ['Guardian school projection loses source',d=>delete d['openapi.json'].components.schemas.guardiansRead.properties.scope_school_ids['x-owner-derived-from'],1],
 ['Guardian receipt acquires personal snapshot',d=>d['payload-registry.json'].slots.find(s=>s.slot==='command_requests.safe_result').owner_profiles.find(p=>p.owner==='guardians').fields.push({property:'legal_name'}),1],
 ['Guardian collection loses approved policy',d=>{const o=d['operations.json'].operations.find(o=>o.id==='guardians_edit');o.implementation_prerequisites.requirements=o.implementation_prerequisites.requirements.filter(r=>!r.includes('registry.guardians/D11 guardian_collection_v1'));},1],
 ['Guardian collection loses emitted event contract',d=>d['events.json'].events=d['events.json'].events.filter(e=>e.type!=='F03.guardian_contacts.create.v1'),1],
 ['Guardian link accidentally defaults active',d=>d['implementation-schema.json'].tables.find(t=>t.name==='guardian_links').columns.find(c=>c.name==='status').default='active',1],
 ['Link school projection loses primary source',d=>delete d['openapi.json'].components.schemas.guardian_linksRead.properties.school_id['x-owner-derived-from'],1],
 ['Link receipt gains private student snapshot',d=>d['payload-registry.json'].slots.find(s=>s.slot==='command_requests.safe_result').owner_profiles.find(p=>p.owner==='guardian_links').fields.push({property:'student_id'}),1],
 ['Link collection loses approved scoped policy',d=>{const o=d['operations.json'].operations.find(o=>o.id==='guardian_links_create');o.implementation_prerequisites.requirements=o.implementation_prerequisites.requirements.filter(r=>!r.includes('registry.guardian_links/D05 guardian_link_collection_v1'));},1],
 ['Link parent picker loses real consumer',d=>{const s=d['modules-ui.json'].screens.find(s=>s.id==='F03.guardian_links');s.operations=s.operations.filter(id=>id!=='guardians_list');},1]
];
for(const[name,mutate,code]of cases){const result=fixtureRun(mutate);if(result.code!==code)throw Error(`${name}: expected rejection=${code}, got ${result.code}\n${result.output.join('\n')}`);}
// Regeneration must preserve user assignments, progress and previously recorded evidence.
const memory={...originals};const plan=JSON.parse(memory['implementation-tasks.json']);const target=plan.tasks.find(t=>t.id==='DB.students');target.assigned_to='synthetic preservation reviewer';target.status='in_progress';target.evidence=['fixture-evidence'];memory['implementation-tasks.json']=JSON.stringify(plan);
const register=JSON.parse(memory['evidence-register.json']);register.records.push({id:'fixture-evidence',task_id:'DB.students',result:'fail',actual:'synthetic preservation fixture only'});memory['evidence-register.json']=JSON.stringify(register);
const virtualFs={readFileSync:p=>memory[path.basename(p)],writeFileSync:(p,v)=>{memory[path.basename(p)]=v},existsSync:p=>Object.hasOwn(memory,path.basename(p))};
function runFile(name){const code=fs.readFileSync(path.join(root,name),'utf8');vm.runInNewContext(code,{require:n=>n==='fs'?virtualFs:n==='path'?path:n==='crypto'?crypto:n==='./Finalize-Delivery-Plan.cjs'?runFile('Finalize-Delivery-Plan.cjs'):n==='./contract-definitions.cjs'?require('./contract-definitions.cjs'):require(n),__dirname:root,console:{log:()=>{},error:s=>{throw Error(s)}}},{timeout:10000});}
runFile('Build-Implementation-Contracts.cjs');const after=JSON.parse(memory['implementation-tasks.json']).tasks.find(t=>t.id==='DB.students');if(after.assigned_to!==target.assigned_to||after.status!=='in_progress'||!after.evidence.includes('fixture-evidence'))throw Error('Regeneration lost progress');if(!JSON.parse(memory['evidence-register.json']).records.some(e=>e.id==='fixture-evidence'))throw Error('Regeneration lost evidence');
console.log(`PASS: ${cases.length} independent positive/negative validation cases and in-memory progress/evidence preservation. No runtime feature tests were executed.`);
