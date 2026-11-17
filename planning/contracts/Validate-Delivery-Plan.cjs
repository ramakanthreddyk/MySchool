const fs=require('fs'),path=require('path'),crypto=require('crypto');
const root=__dirname,read=n=>JSON.parse(fs.readFileSync(path.join(root,n),'utf8').replace(/^\uFEFF/,''));
const schema=read('implementation-schema.json'),api=read('openapi.json'),catalogue=read('operations.json'),ui=read('modules-ui.json'),inventory=read('schema-review-inventory.json'),routes=read('route-guards.json'),flow=read('end-to-end-flows.json'),plan=read('implementation-tasks.json'),evidence=read('evidence-register.json'),matrix=read('rbac-matrix.json');
const errors=[];const check=(yes,why)=>{if(!yes)errors.push(why)};
function unique(items,label){const seen=new Set();for(const id of items){check(!seen.has(id),`${label} duplicate ${id}`);seen.add(id)}return seen;}
const tables=new Map(schema.tables.map(t=>[t.name,t])),tasks=new Map(plan.tasks.map(t=>[t.id,t])),ops=new Map(catalogue.operations.map(o=>[o.id,o]));
const fieldPolicy=read('field-policy.json');
check(catalogue.permissions.some(p=>p.key==='students.view.personal'&&p.action==='field_read'),'Student personal clearance is missing');
for(const name of ['local_reference','legal_name','preferred_name','birth_date','gender_code','photo_asset_id']){
 check(tables.get('students').columns.find(c=>c.name===name)?.classification==='personal','Student identity classification missing '+name);
 check(fieldPolicy.tables.find(t=>t.table==='students').fields.find(f=>f.name===name)?.read_permission==='students.view.personal','Student personal field permission missing '+name);
 check(api.components.schemas.studentsRead.properties[name]['x-classification']==='personal','Student DTO classification mismatch '+name);
}
check(tables.get('students').columns.find(c=>c.name==='status').default==='prospect','Student authoring must default to prospect');
for(const [table,field,permission]of [['guardians','legal_name','guardians.view.personal'],['guardian_contacts','value','guardian_contacts.view.personal'],['guardian_links','guardian_id','guardian_links.view.personal'],['student_contact_authorities','contact_value','student_contact_authorities.view.personal']]){
 check(tables.get(table).columns.find(c=>c.name===field)?.classification==='personal','Guardian identity classification missing '+table+'.'+field);
 check(fieldPolicy.tables.find(t=>t.table===table).fields.find(f=>f.name===field)?.read_permission===permission,'Guardian field clearance missing '+table+'.'+field);
 check(catalogue.permissions.some(p=>p.key===permission&&p.action==='field_read'),'Guardian personal permission missing '+permission);
 check(api.components.schemas[table+'Read'].properties[field]['x-classification']==='personal','Guardian DTO classification missing '+table+'.'+field);
}
for(const id of ['guardians_create','guardians_verify-contact','guardian_links_verify','guardian_links_activate','guardian_access_grants_grant','guardian_access_grants_revoke']){
 const requirement=ops.get(id)?.implementation_prerequisites,t=tasks.get('API.'+id);
 for(const name of ['students','guardian_user_bindings','guardian_access_grants','policy_bindings','objects','object_scan_results'])check(requirement?.tables.includes(name)&&t?.depends_on.includes('DB.'+name),'Guardian owner dependency missing '+id+'/'+name);
 for(const rule of requirement?.requirements||[])check(t?.acceptance.includes(rule),'Guardian acceptance missing '+id);
}
for(const key of ['guardian_link_version','guardian_binding_version']){const model=api.components.schemas.guardian_access_grants_grantInput;check(model.required.includes(key)&&model.properties[key]?.type==='integer'&&model.properties[key]?.minimum===1,'Guardian grant source version missing '+key);}
for(const name of ['guardian_user_bindings','guardian_access_grants'])check(tasks.get('API.portal_children').depends_on.includes('DB.'+name),'Portal child source dependency missing '+name);
check(ui.screens.find(s=>s.id==='F03.guardians')?.route==='/tenants/:tenantId/admin/guardians','Shared guardian must use an organisation route');
for(const kind of ['Create','Update'])check(api.components.schemas['guardians'+kind].properties.children.properties.guardian_contacts.maxItems===20,'Guardian collected children must be bounded');
check(api.components.schemas.guardiansRead.properties.scope_school_ids?.['x-owner-derived-from']?.includes('verified guardian_links'),'Guardian school projection must derive from actual verified links');
const guardianReceipt=read('payload-registry.json').slots.find(s=>s.slot==='command_requests.safe_result').owner_profiles.find(p=>p.owner==='guardians');
for(const name of ['guardians.create','guardians.edit','guardian_contacts.create'])check(read('events.json').events.some(e=>e.type==='F03.'+name+'.v1'&&e.producer==='students'&&e.source_operation==='guardians_'+(name.endsWith('.edit')?'edit':'create')),'Missing registered guardian collection event '+name);
check(read('events.json').events.find(e=>e.type==='F03.guardian_contacts.create.v1')?.source_operations?.includes('guardians_edit'),'Contact append event must include its edit consumer');
check(guardianReceipt?.legacy===false&&guardianReceipt.fields.map(f=>f.property).sort().join(',')==='id,version','Guardian receipts must contain only closed id/version');
check(tables.get('guardian_links').columns.find(c=>c.name==='status')?.default==='pending','Collected guardian links must default pending');
check(api.components.schemas.guardian_linksRead.properties.school_id?.['x-owner-derived-from']?.includes('students.school_id'),'Link school must derive from the actual student');
const linkReceipt=read('payload-registry.json').slots.find(s=>s.slot==='command_requests.safe_result').owner_profiles.find(p=>p.owner==='guardian_links');
check(linkReceipt?.legacy===false&&linkReceipt.fields.map(f=>f.property).sort().join(',')==='id,version','Link receipts must contain only closed id/version');
for(const id of ['guardian_links_list','guardian_links_view','guardian_links_create','guardian_links_edit'])check(ops.get(id).implementation_prerequisites.requirements.some(r=>r.includes('registry.guardian_links/D05 guardian_link_collection_v1')),'Link collection requires its concrete scoped approved policy '+id);
for(const id of ['students_list','guardians_list','students_view','guardians_view'])check(ui.screens.find(s=>s.id==='F03.guardian_links').operations.includes(id),'Link reference consumer missing '+id);
for(const id of ['guardians_create','guardians_edit','guardians_guardian_contacts_list'])check(ops.get(id).implementation_prerequisites.requirements.some(r=>r.includes('registry.guardians/D11 guardian_collection_v1')),'Guardian collection needs its concrete approved policy '+id);
for(const id of ['students_list','students_view','students_create','students_edit']){
 const requirement=ops.get(id)?.implementation_prerequisites,t=tasks.get('API.'+id);
 for(const name of ['schools','policy_versions','policy_bindings','workflow_instances','command_requests','student_aliases','guardian_links','student_contact_authorities'])check(requirement?.tables.includes(name)&&t?.depends_on.includes('DB.'+name),'Student owner prerequisite missing '+id+'/'+name);
 for(const rule of requirement?.requirements||[])check(t?.acceptance.includes(rule),'Student owner acceptance missing '+id);
}
unique(schema.tables.map(t=>t.name),'table');unique(catalogue.operations.map(o=>o.id),'operation');unique(catalogue.permissions.map(p=>p.key),'permission');unique(plan.tasks.map(t=>t.id),'task');unique(routes.routes.map(r=>r.id),'route ID');unique(inventory.columns.map(c=>c.id),'column card');unique(inventory.relations.map(r=>r.id),'relation card');
const guardIds=unique(routes.guards.map(g=>g.id),'guard');
unique(routes.routes.map(r=>r.route.replace(/:[A-Za-z][A-Za-z0-9_]*/g,':param')),'route/component path');
let fkCount=0,colCount=0;
for(const t of schema.tables){
 unique(t.columns.map(c=>c.name),`${t.name} column`);colCount+=t.columns.length;fkCount+=t.foreign_keys.length;
 check(tasks.has('DB.'+t.name),`No DB task ${t.name}`);
 for(const c of t.columns){const card=inventory.columns.filter(x=>x.table===t.name&&x.column===c.name);check(card.length===1,`Column coverage ${t.name}.${c.name}`);if(card.length===1){check(card[0].sql_type===c.type&&card[0].nullable===c.nullable,`Column type/null mismatch ${t.name}.${c.name}`);check(card[0].classification&&card[0].retention_category&&card[0].task,`Column policy missing ${t.name}.${c.name}`)}}
 for(const fk of t.foreign_keys){const target=tables.get(fk.referenced_table);check(!!target,`Missing FK target ${t.name}`);check(fk.columns.length===fk.referenced_columns.length,`FK arity ${t.name}`);for(let i=0;i<fk.columns.length;i++){const a=t.columns.find(c=>c.name===fk.columns[i]),b=target?.columns.find(c=>c.name===fk.referenced_columns[i]);check(a&&b&&a.type===b.type,`FK type mismatch ${t.name}.${fk.columns[i]}`)}const keys=[target?.primary_key,...(target?.unique||[])];check(keys.some(k=>k?.join(',')===fk.referenced_columns.join(',')),`FK unique target ${t.name}`);if(t.scope==='tenant'&&target?.scope==='tenant')check(fk.columns.includes('tenant_id')&&fk.referenced_columns.includes('tenant_id'),`Tenant FK missing ${t.name}`)}
}
check(inventory.columns.length===colCount,'Column card totals mismatch');check(inventory.relations.length===fkCount,'Relation totals mismatch');
const unlinkedUuid=schema.tables.flatMap(t=>t.columns.filter(c=>c.type==='uuid'&&!['id','tenant_id'].includes(c.name)&&!t.foreign_keys.some(f=>f.columns.includes(c.name))).map(c=>t.name+'.'+c.name));
check(inventory.logical_references.length===unlinkedUuid.length,'Undocumented logical UUID count');for(const id of unlinkedUuid)check(inventory.logical_references.some(r=>r.id===id&&r.kind&&r.validation&&tasks.has(r.task)),`Undocumented non-FK UUID ${id}`);
const endpoints=new Set();
for(const o of catalogue.operations){
 const signature=o.method+' '+o.path.replace(/\{[^}]+\}/g,'{}');check(!endpoints.has(signature),`Duplicate method/path ${signature}`);endpoints.add(signature);
 const http=api.paths[o.path]?.[o.method];check(http?.operationId===o.id,`API/catalogue mismatch ${o.id}`);check(tasks.has('API.'+o.id),`API task missing ${o.id}`);
 check(o.consumers?.length,`No UI/service consumer ${o.id}`);for(const c of o.consumers||[])check(c.kind==='verified_provider_ingress'||routes.routes.some(r=>r.id===c.id&&r.operations.includes(o.id)),`Consumer does not actually call operation ${o.id}/${c.id}`);
 check(o.guards?.length,`No API guards ${o.id}`);for(const g of o.guards||[])check(guardIds.has(g),`Unknown API guard ${o.id}/${g}`);
 const policy=matrix.policies.find(p=>p.key===o.permission);check(!!policy,`No RBAC policy ${o.id}`);check(o.rbac_relations,`No relation rule ${o.id}`);
 const passwordProofs={local_password_login:['/auth/password/login','LocalLoginInput'],local_password_change:['/auth/password/change','LocalPasswordChangeInput'],own_password_change:['/api/v1/me/password','LocalOwnPasswordInput']};
 if(passwordProofs[o.id]){
  const [expectedPath,expectedRequest]=passwordProofs[o.id];
  check(o.method==='post'&&o.path===expectedPath&&o.request===expectedRequest&&o.response==='LocalAuthResult'&&o.retry_mode==='reauthenticate'&&o.table===null,`Invalid local authentication proof boundary ${o.id}`);
  check(!http.parameters.some(p=>p.name==='Idempotency-Key'),'Passwords cannot enter reusable owner retry receipts '+o.id);
 }else if(['local_mfa_status','local_mfa_enroll','local_mfa_confirm','local_mfa_verify'].includes(o.id)){
  const expected={local_mfa_status:['/auth/mfa/status','LocalMfaEmpty','LocalMfaStatus'],local_mfa_enroll:['/auth/mfa/enroll','LocalMfaPassword','LocalMfaEnroll'],local_mfa_confirm:['/auth/mfa/confirm','LocalMfaCode','LocalMfaVerified'],local_mfa_verify:['/auth/mfa/verify','LocalMfaCode','LocalMfaVerified']}[o.id];
  check(o.method==='post'&&o.path===expected[0]&&o.request===expected[1]&&o.response===expected[2]&&o.retry_mode==='reauthenticate'&&o.table==='local_totp_factors'&&http.security?.some(s=>s.browserSession),`Invalid local MFA proof boundary ${o.id}`);
  check(!http.parameters.some(p=>p.name==='Idempotency-Key'),'TOTP proofs cannot enter reusable owner retry receipts '+o.id);
 }else if(o.method!=='get'&&!o.id.endsWith('_webhook'))check(http.parameters.some(p=>p.name==='Idempotency-Key'&&p.required),`Write key absent ${o.id}`);
 if(o.method!=='get'&&o.path.includes('{id}')&&!o.id.endsWith('_webhook'))check(http.parameters.some(p=>p.name==='If-Match'&&p.required),`Version guard absent ${o.id}`);
 if(o.id.endsWith('_webhook'))check(o.guards.includes('G-PROVIDER')&&!o.guards.includes('G-MEMBERSHIP'),`Provider proof boundary ${o.id}`);
 if(o.table==='plan_versions')check(o.path.startsWith('/api/v1/platform/')&&o.guards.includes('G-OPERATOR')&&!o.guards.includes('G-MEMBERSHIP'),`Global catalogue falsely tenant-bound ${o.id}`);
 if(['applicant_view','applicant_accept','payer_view','payer_intent','document_verify'].includes(o.id))check(o.guards.includes('G-TOKEN')&&!o.guards.includes('G-MEMBERSHIP'),`Token proof boundary ${o.id}`);
}
for(const s of ui.screens){const t=tables.get(s.id.split('.').slice(1).join('.'));if(t?.owner==='payroll')check(!s.roles.some(r=>['accountant','controller'].includes(r)),`Accounting role on payroll UI ${s.id}`);if(s.area==='platform')check(s.route.startsWith('/platform/')&&s.guards.includes('G-OPERATOR'),`Platform guard/route ${s.id}`);if(s.area==='tenant')check(s.route.startsWith('/tenants/:tenantId/admin/'),`Tenant admin route ${s.id}`)}
for(const p of catalogue.permissions){if(p.key.endsWith('.salary'))check(p.roles.every(r=>['payroll_preparer','payroll_approver'].includes(r)),`Salary leakage ${p.key}`);check(!p.roles.includes('explicit_current_owner_or_token_context'),`Placeholder role ${p.key}`);check(p.roles.length||p.principal_types?.length,`Empty RBAC/principal policy ${p.key}`)}
for(const[name,model]of Object.entries(api.components.schemas))if(/Create$|Update$|ChildInput$|AuthorInput$|Input$/.test(name))for(const f of Object.keys(model.properties||{}))check(!/_by_(user|membership|principal)_id$|^actor_|^(before|after|approved|source|calculation|evidence)_snapshot$/.test(f),`Actor/snapshot authoring leakage ${name}.${f}`);
for(const r of routes.routes){check(tasks.has('UI.'+r.id),`No UI/route task ${r.id}`);for(const g of r.guards||[])check(guardIds.has(g),`Unknown route guard ${r.id}/${g}`);for(const id of r.operations||[])check(ops.has(id),`Route consumes unknown API ${r.id}/${id}`)}
for(const name of ['children','attendance','balances','results','notices','documents','cases','learning'])check(ui.portal_screens.some(s=>s.id==='portal.'+name),`Portal UI missing ${name}`);
check(ops.has('platform_onboard')&&!ops.has('organisations_create'),'First tenant must use verified platform bootstrap, not preexisting tenant creation');
check(ops.get('platform_onboard')?.guards.includes('G-OPERATOR')&&!ops.get('platform_onboard')?.guards.includes('G-MEMBERSHIP'),'Bootstrap proof must not require nonexistent membership');
check(ops.has('session_logout')&&flow.login_steps.some(s=>s.id==='L09'&&s.operations.includes('session_logout')),'Logout replay flow must include local revoke API');
const colors=new Map();function visit(id){if(colors.get(id)===2)return;if(colors.get(id)===1){errors.push('Task dependency cycle '+id);return}colors.set(id,1);const t=tasks.get(id);for(const d of t?.depends_on||[]){check(tasks.has(d),`Missing task dependency ${id}->${d}`);if(tasks.has(d))visit(d)}colors.set(id,2)}for(const id of tasks.keys())visit(id);
const permittedStatus=new Set(['planned','in_progress','blocked','needs_review','done']);
const workflows=read('workflow-contracts.json');
for(const id of ['schools_activate','academic_years_activate']){
 const requirement=ops.get(id)?.implementation_prerequisites,task=tasks.get('API.'+id),workflow=workflows.contracts.find(w=>w.operation===id);
 check(requirement?.tables?.length&&requirement?.requirements?.length,'Missing concrete activation requirements '+id);
 for(const name of ['terms','policy_versions','policy_bindings','command_requests','workflow_instances','objects','object_scan_results','job_runs'])check(requirement?.tables?.includes(name),'Missing activation owner dependency '+id+'/'+name);
 for(const name of requirement?.tables||[])check(task?.depends_on.includes('DB.'+name),'Activation task omits owner dependency '+id+'/'+name);
 check(task?.depends_on.includes('BASE.objects'),'Activation lacks authorized evidence infrastructure '+id);
 for(const rule of requirement?.requirements||[]){check(task?.acceptance.includes(rule),'Activation acceptance omits rule '+id);check(workflow?.preconditions.includes(rule),'Activation workflow omits rule '+id);}
}
check(tasks.get('API.academic_years_activate')?.depends_on.includes('API.schools_activate'),'Year activation lacks active-school dependency');
check(!tasks.get('API.schools_activate')?.depends_on.includes('API.academic_years_activate'),'Circular school/year activation prerequisite');
for(const t of plan.tasks){check(permittedStatus.has(t.status),`Invalid task status ${t.id}`);check(t.acceptance.length&&t.required_evidence.length,`Missing evaluation ${t.id}`);if(t.status==='done'){
 check(t.reviewed_by&&t.completed_at,`Unreviewed done task ${t.id}`);check(t.depends_on.every(id=>tasks.get(id)?.status==='done'),`Done before dependencies ${t.id}`);
 const ev=evidence.records.filter(e=>e.task_id===t.id&&e.task_spec_hash===t.spec_hash&&e.result==='pass'&&e.reviewed_by&&e.reviewed_at&&e.build_id&&e.artifact_links?.length&&e.scenario_ids?.length&&e.expected&&e.actual&&e.contract_hashes);
 check(ev.length,'Done without reviewed runtime evidence '+t.id);
 const valid=ev.filter(e=>Object.entries(e.contract_hashes).every(([name,hash])=>path.basename(name)===name&&fs.existsSync(path.join(root,name))&&crypto.createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex')===hash));
 check(valid.length,'Done with stale contract evidence '+t.id);
 if(valid.length){const cover=valid[valid.length-1].coverage||{};const included=(key,need)=>check(need.every(id=>cover[key]?.includes(id)),`Done with incomplete ${key} coverage ${t.id}`);
  if(t.id.startsWith('DB.')){const name=t.id.slice(3);included('column_ids',inventory.columns.filter(c=>c.table===name).map(c=>c.id));included('relation_ids',inventory.relations.filter(r=>r.source_table===name).map(r=>r.id));included('logical_reference_ids',inventory.logical_references.filter(r=>r.task===t.id).map(r=>r.id));}
  if(t.id.startsWith('API.')){const o=ops.get(t.id.slice(4));included('api_cases',o.evaluation);included('guards',o.guards);}
  if(t.id.startsWith('UI.')){const r=routes.routes.find(r=>'UI.'+r.id===t.id);included('operation_ids',r.operations);included('guards',r.guards);}
 }
 }}
check(flow.features.length===24,'Feature journey coverage');for(const m of ui.modules){const f=flow.features.find(f=>f.module===m.id);check(!!f,'No end-to-end flow '+m.id);check(f&&tasks.has(f.task),'No end-to-end task '+m.id);check(f?.ordered_steps?.length,'No ordered journey '+m.id);for(const s of f?.ordered_steps||[]){check(ops.has(s.operation_id)&&f.operations.includes(s.operation_id),'Ordered step untracked '+m.id+'/'+s.operation_id);check(tasks.get(f.task)?.depends_on.includes(s.task),'Step has no completion dependency '+s.task)}for(const id of f?.operations||[])check(tasks.has('API.'+id)&&tasks.get(f.task)?.depends_on.includes('API.'+id),'Flow missing API task/dependency '+id);for(const t of f?.tables||[])check(tasks.has('DB.'+t)&&tasks.get(f.task)?.depends_on.includes('DB.'+t),'Flow missing DB task/dependency '+t)}
check(flow.login_steps.length===9,'Login journey coverage');
if(errors.length){console.error(errors.join('\n'));process.exitCode=1}else console.log(`PASS: ${tables.size} tables, ${colCount} columns, ${fkCount} relationships, ${ops.size} APIs, ${routes.routes.length} routes/components, ${tasks.size} tasks and 24 login-to-feature journeys; no structural coverage or dependency gaps detected. Runtime evidence remains pending.`);
