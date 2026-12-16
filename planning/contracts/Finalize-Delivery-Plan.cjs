// Semantic audit corrections, route/guard contracts and an evidence-gated implementation backlog.
// Loaded after the source contract builder. Files are specifications, never runtime implementations.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const root=__dirname,read=n=>JSON.parse(fs.readFileSync(path.join(root,n),'utf8').replace(/^\uFEFF/,''));
const save=(n,v)=>fs.writeFileSync(path.join(root,n),JSON.stringify(v,null,2)+'\n');
const schema=read('implementation-schema.json'),api=read('openapi.json'),catalogue=read('operations.json'),ui=read('modules-ui.json'),wf=read('workflow-contracts.json'),fieldPolicy=read('field-policy.json'),trace=read('table-traceability.json');
const tableBy=new Map(schema.tables.map(t=>[t.name,t])),operationBy=new Map(catalogue.operations.map(o=>[o.id,o]));
// Command JSON is trusted owner storage, never a generic staff/export projection.
// Replays decode through the currently authorized source owner, not command_requests.view.
for(const name of ['safe_result','request_payload']){
 tableBy.get('command_requests').columns.find(c=>c.name===name).classification='system_only';
 const field=fieldPolicy.tables.find(t=>t.table==='command_requests').fields.find(f=>f.name===name);
 field.classification='system_only';field.read_permission=null;field.export='Never generic export; only closed source-owner outcomes after current source action/view/field authorization';
 for(const suffix of ['Read','Create','Update','ChildInput']){const model=api.components.schemas['command_requests'+suffix];if(model?.properties){delete model.properties[name];if(model.required)model.required=model.required.filter(k=>k!==name);}}
}
// Student identity needs separate, same-binding personal clearance.
for(const [name,fields] of [['students',['local_reference','legal_name','preferred_name','birth_date','gender_code','photo_asset_id']],['student_aliases',['value']]]){
 for(const c of tableBy.get(name).columns)if(fields.includes(c.name))c.classification='personal';
 for(const f of fieldPolicy.tables.find(t=>t.table===name).fields)if(fields.includes(f.name)){f.classification='personal';f.read_permission=name+'.view.personal';}
 catalogue.permissions.push({key:name+'.view.personal',module:'F03',action:'field_read',roles:['registrar','safeguarding_reviewer'],scope:'Current record action/view and personal clearance on the same qualifying binding; scoped hard denial wins',guard_contract:'G-FIELD'});
}
tableBy.get('students').columns.find(c=>c.name==='status').default='prospect';
// Shared guardian records are personal; contact identifiers are never ordinary metadata.
const guardianPersonal=[['guardians',['legal_name','contact_visibility'],'guardians.view.personal'],['guardian_contacts',['guardian_id','value'],'guardian_contacts.view.personal'],['guardian_links',['student_id','guardian_id','verified_by_user_id'],'guardian_links.view.personal'],['guardian_user_bindings',['guardian_id'],'guardian_links.view.personal'],['student_contact_authorities',['student_id','guardian_id','name','contact_value'],'student_contact_authorities.view.personal']];
for(const [name,names,permission]of guardianPersonal){
 for(const c of tableBy.get(name).columns)if(names.includes(c.name))c.classification='personal';
 for(const f of fieldPolicy.tables.find(t=>t.table===name).fields)if(names.includes(f.name)){f.classification='personal';f.read_permission=permission;}
}
for(const key of [...new Set(guardianPersonal.map(p=>p[2]))])catalogue.permissions.push({key,module:'F03',action:'field_read',roles:['registrar','safeguarding_reviewer'],scope:'Current same-binding source action/view and personal field clearance through actual student-linked school or organisation authority; scoped hard denial wins, route school is not proof',guard_contract:'G-FIELD'});
api.components.schemas.guardian_access_grants_grantInput.properties.purposes.uniqueItems=true;
tableBy.get('guardians').columns.find(c=>c.name==='status').default='active';
tableBy.get('guardian_links').columns.find(c=>c.name==='status').default='pending';
tableBy.get('guardian_links').implementation_constraints.push({id:'guardian.link.collection',kind:'owner_deferred_constraint',expression:'Immutable link/student/guardian identity; inclusive nonterminal pair interval overlap exclusion under original tenant/root lock; pending-only ordinary writes with no retained proof, account or grant authority',contract:'40_Pending_Guardian_Links.md'});
api.components.schemas.guardian_linksRead.properties.school_id={type:'string',format:'uuid','x-owner-derived-from':'students.school_id through immutable guardian_links.student_id'};
for(const kind of ['Create','Update'])api.components.schemas['guardian_links'+kind].properties.relationship.enum=['parent','guardian','carer'];
tableBy.get('guardian_contacts').implementation_constraints.push({id:'guardian.contact.collection',kind:'owner_deferred_constraint',expression:'Append-only collected contacts; normalized duplicate and primary kind/purpose exclusion; channel permission requires separate current proof; selected runtime columns exclude verified_at and channel activation',contract:'39_Guardian_Staff_Collection.md'});
for(const kind of ['Create','Update'])api.components.schemas['guardians'+kind].properties.children.properties.guardian_contacts.maxItems=20;
api.components.schemas.guardiansRead.properties.scope_school_ids={type:'array',maxItems:1000,uniqueItems:true,items:{type:'string',format:'uuid'},'x-owner-derived-from':'Current verified guardian_links through students.school_id; only actor-authorized schools'};
tableBy.get('guardian_user_bindings').implementation_constraints.push({id:'guardian.binding.verification_finite',kind:'sql_check',expression:"isfinite(verified_at) AND extract(year FROM verified_at AT TIME ZONE 'UTC') BETWEEN 1 AND 9999"});
tableBy.get('guardian_access_grants').implementation_constraints.push({id:'guardian.grant.access_version',kind:'sql_check',expression:'access_version>0'},
 {id:'guardian.grant.source',kind:'owner_deferred_constraint',expression:'Exact verified guardian/account/link identity, immutable source IDs and bound membership account, finite school-local covered intervals, serialized unrevoked overlap exclusion; current purpose/review/parent state at use',contract:'38_Guardian_Authority_Foundation.md'});
for(const key of ['guardian_link_version','guardian_binding_version']){
 api.components.schemas.guardian_access_grants_grantInput.properties[key]={type:'integer',minimum:1,maximum:2147483647};
 api.components.schemas.guardian_access_grants_grantInput.required.push(key);
}
tableBy.get('platform_audit_records').implementation_constraints.push({id:'platform_audit.actor',kind:'sql_check',expression:'num_nonnulls(actor_user_id,actor_principal_id) = 1'},{id:'platform_audit.sequence',kind:'sql_check',expression:'audit_sequence > 0'});
tableBy.get('payment_transactions').implementation_constraints.push({id:'payment.confirmed_online_identity',kind:'sql_check',expression:"method <> 'online' OR status NOT IN ('confirmed','reversed') OR (merchant_id IS NOT NULL AND provider IS NOT NULL AND provider_transaction_id IS NOT NULL)"});
// Actor, approval evidence and immutable snapshots are owner-derived, even on child input DTOs.
for(const[name,model]of Object.entries(api.components.schemas))if(/Create$|Update$|ChildInput$|AuthorInput$|Input$/.test(name)&&model.properties){
 for(const f of Object.keys(model.properties))if(/_by_(user|membership|principal)_id$|^actor_|^(before|after|approved|source|calculation|evidence)_snapshot$|^(accepted|verified|approved|submitted|published|recorded|entered|received|locked|completed|reviewed|applied|claimed)_at$/.test(f)){
  delete model.properties[f];if(model.required)model.required=model.required.filter(n=>n!==f);
 }
}
// SQL/DTO precision and fixed-length constraints must agree before runtime SQL rejects an overflow.
function constrainType(property,column){if(!property)return;if(property.anyOf){for(const choice of property.anyOf)if(choice.type!=='null')constrainType(choice,column);return;}
 const numeric=column.type.match(/^numeric\((\d+),(\d+)\)$/);if(numeric){const precision=Number(numeric[1]),scale=Number(numeric[2]);property.type='string';property.pattern=`^-?[0-9]{1,${precision-scale}}(?:\\.[0-9]{1,${scale}})?$`;property.maxLength=precision+2;property['x-sql-precision']=precision;property['x-sql-scale']=scale;}
 if(column.type==='bigint'){property.type='string';property.maxLength=19;property['x-range-validation']='Unsigned canonical representation here; owner checks <= 9223372036854775807 and positive/nonnegative invariant';}
 const fixed=column.type.match(/^char\((\d+)\)$/);if(fixed){property.minLength=Number(fixed[1]);property.maxLength=Number(fixed[1]);if(Number(fixed[1])===3)property.pattern='^[A-Z]{3}$';}
}
for(const[name,model]of Object.entries(api.components.schemas)){
 const table=schema.tables.find(t=>name===t.name+'Read'||name===t.name+'Create'||name===t.name+'Update'||name===t.name+'ChildInput'||name.endsWith('_'+t.name+'AuthorInput'));
 if(table&&model.properties)for(const c of table.columns){constrainType(model.properties[c.name],c);if(model.properties[c.name])model.properties[c.name]['x-classification']=c.classification;}
}
const newApiDefinitions=[
 {id:'platform_onboard',method:'post',path:'/api/v1/platform/organisations/onboard',permission:'platform.onboard',request:'OnboardOrganisationInput',response:'OnboardOrganisationResult',description:'Verified operations/security operator creates one organisation and bounded first owner atomically, using independent verified ownership reference; no arbitrary membership bootstrap'},
 {id:'session_logout',method:'post',path:'/api/v1/me/logout',permission:'identity.logout',request:null,response:'LogoutResult',description:'Revoke current local/provider session binding and record global audit; no school membership required; never auto-register a revoked session on subsequent /me'},
 {id:'access_context',method:'get',path:'/api/v1/tenants/{tenantId}/access-context',permission:'context.access',request:null,response:'AccessContext',description:'Current actor-visible scopes/permissions/capabilities/field clearances; advisory UI snapshot, never server authorization'},
 {id:'offered_plans',method:'get',path:'/api/v1/tenants/{tenantId}/commercial/offered-plans',permission:'commercial.offered_plans',request:null,response:'OfferedPlans',description:'Offered public commercial projection only; no global operator/draft catalogue access'}
];
api.components.schemas.AccessContext={type:'object',additionalProperties:false,required:['membership_id','access_version','entitlement_version','school_ids','entity_ids','permission_keys','capability_keys'],properties:{membership_id:{type:'string',format:'uuid'},access_version:{type:'integer',minimum:1},entitlement_version:{type:'integer',minimum:1},school_ids:{type:'array',maxItems:1000,items:{type:'string',format:'uuid'}},entity_ids:{type:'array',maxItems:1000,items:{type:'string',format:'uuid'}},permission_keys:{type:'array',maxItems:10000,items:{type:'string',maxLength:100}},capability_keys:{type:'array',maxItems:10000,items:{type:'string',maxLength:150}},field_grants:{type:'array',maxItems:10000,items:{type:'string',maxLength:150}},auth_level:{enum:['basic','mfa','strong']}}};
delete api.components.schemas.AccessContext.properties.school_ids;delete api.components.schemas.AccessContext.properties.entity_ids;
api.components.schemas.AccessContext.required=api.components.schemas.AccessContext.required.filter(n=>!['school_ids','entity_ids'].includes(n)).concat(['schools','entities']);
api.components.schemas.AccessContext.properties.module_profile={oneOf:[{type:'null'},{type:'object',additionalProperties:false,required:['key','label','modules'],properties:{key:{type:'string',enum:['core','learning','complete']},label:{type:'string',maxLength:100},modules:{type:'array',maxItems:24,uniqueItems:true,items:{type:'string',pattern:'^F(?:0[1-9]|1[0-9]|2[0-4])$'}}}}]};
api.components.schemas.AccessContext.required.push('module_profile');
api.components.schemas.AccessContext.properties.schools={type:'array',maxItems:1000,items:{type:'object',additionalProperties:false,required:['id','name','timezone'],properties:{id:{type:'string',format:'uuid'},name:{type:'string',maxLength:200},timezone:{type:'string',maxLength:64}}}};
api.components.schemas.AccessContext.properties.entities={type:'array',maxItems:1000,items:{type:'object',additionalProperties:false,required:['id','name','currency'],properties:{id:{type:'string',format:'uuid'},name:{type:'string',maxLength:200},currency:{type:'string',pattern:'^[A-Z]{3}$'}}}};
api.components.schemas.Memberships.items.properties.tenant_name={type:'string',maxLength:200};api.components.schemas.Memberships.items.required.push('tenant_name');
api.components.schemas.LogoutResult={type:'object',additionalProperties:false,required:['status'],properties:{status:{const:'signed_out',type:'string'}}};
api.components.schemas.OnboardOrganisationInput={type:'object',additionalProperties:false,required:['name','region','timezone','data_residency_region','currency','owner_user_id','ownership_review_reference'],properties:{name:{type:'string',minLength:1,maxLength:200},region:{type:'string',minLength:1,maxLength:64},timezone:{type:'string',minLength:1,maxLength:64},data_residency_region:{type:'string',minLength:1,maxLength:64},currency:{type:'string',pattern:'^[A-Z]{3}$'},owner_user_id:{type:'string',format:'uuid'},ownership_review_reference:{type:'string',minLength:1,maxLength:100}}};
api.components.schemas.OnboardOrganisationResult={type:'object',additionalProperties:false,required:['tenant_id','membership_id','status'],properties:{tenant_id:{type:'string',format:'uuid'},membership_id:{type:'string',format:'uuid'},status:{const:'onboarding',type:'string'}}};
api.components.schemas.Me.properties.platform_roles={type:'array',maxItems:5,items:{enum:['commercial','support','security','operations','catalogue_approver']}};
api.components.schemas.Me.required.push('platform_roles');
api.components.schemas.Me.properties.auth_level={enum:['basic','mfa','strong']};
api.components.schemas.Me.required.push('auth_level');
api.components.schemas.Me.properties.password_available={type:'boolean'};
api.components.schemas.Me.required.push('password_available');
api.components.schemas.OfferedPlans={type:'array',maxItems:100,items:{type:'object',additionalProperties:false,required:['plan_id','name','terms_version','currency','price_summary'],properties:{plan_id:{type:'string',format:'uuid'},name:{type:'string',maxLength:200},terms_version:{type:'string',maxLength:100},currency:{type:'string',pattern:'^[A-Z]{3}$'},price_summary:{type:'string',maxLength:2000},capability_keys:{type:'array',maxItems:1000,items:{type:'string',maxLength:150}}}}};
for(const d of newApiDefinitions){
 api.paths[d.path]={[d.method]:{operationId:d.id,tags:['shared'],security:[{bearerAuth:[]}],parameters:d.path.includes('{tenantId}')?[{name:'tenantId',in:'path',required:true,schema:{type:'string',format:'uuid'}}]:[],responses:{'200':{description:d.description,content:{'application/json':{schema:{$ref:'#/components/schemas/'+d.response}}}}},'x-permission':d.permission}};
 const o={...d,module:'shared',table:d.id==='platform_onboard'?'organisations':null,transaction:d.id==='platform_onboard'?'Atomic verified review + organisation + bounded owner membership/role/scope + global audit; organisation key/review uniqueness and canonical request hash enforce replay':'INV-ACCESS, INV-SCOPE; current authorized projection only'};catalogue.operations.push(o);operationBy.set(o.id,o);
 catalogue.permissions.push({key:d.permission,module:'shared',action:d.id,roles:d.id==='platform_onboard'?['platform_operations','platform_security']:['authenticated_user'],scope:d.description});
}
const ownerRoles={
 payroll:['payroll_preparer','payroll_approver'],accounting:['accountant','controller'],
 website:['publisher'],media:['media_editor','consent_reviewer','publisher'],
 procurement:['purchaser','receiver','finance_approver'],inventory:['storekeeper','receiver','finance_approver'],
 boarding:['warden'],meals:['kitchen_supervisor'],health:['health_specialist','care_staff'],
 'progress-support':['specialist','academic_head']
};
const ownerApprovers={payroll:['payroll_approver'],accounting:['controller'],website:['publisher'],media:['consent_reviewer','publisher'],procurement:['finance_approver'],inventory:['finance_approver'],boarding:['warden'],meals:['kitchen_supervisor'],health:['health_specialist'],'progress-support':['specialist','academic_head']};
for(const p of catalogue.permissions){
 if(p.key==='provider.verified_ingress'){p.roles=[];p.principal_types=['verified_provider'];}
 else if(['public.page','public.enquiry'].includes(p.key)){p.roles=[];p.principal_types=['anonymous'];}
 else if(['public.verify','applicant.token','applicant.accept','payer.token','payer.intent'].includes(p.key)){p.roles=[];p.principal_types=['bounded_token_holder'];}
 else if(p.key.startsWith('portal.')){
  p.roles=/balances|receipts/.test(p.key)?['payer']:p.key==='portal.submission'?['student']:['guardian','student'];
  p.principal_types=['authenticated_human'];p.scope+='; role alone is insufficient: current verified relationship and purpose are required';
 }else if(p.roles.includes('explicit_current_owner_or_token_context')){p.roles=['authenticated_user'];p.principal_types=['authenticated_human'];p.scope+='; require the source resource/action permission and current owner relation, never authentication alone';}
 const t=schema.tables.find(t=>p.key.startsWith(t.name+'.'));
 if(!t)continue;
 if(p.key.endsWith('.salary'))p.roles=['payroll_preparer','payroll_approver'];
 else if(p.key.endsWith('.clinical'))p.roles=['health_specialist'];
 else if(ownerRoles[t.owner]){
  const allowed=p.independent_approval?ownerApprovers[t.owner]:ownerRoles[t.owner];
  p.roles=p.roles.filter(r=>allowed.includes(r));
  if(!p.roles.length)p.roles=allowed.slice();
 }
 p.guard_contract='G-ACTION';p.template_status='eligible role templates, not an automatic permission assignment';
}
// Global catalogue operations are platform-scoped, not a tenant URL that demands a fake school membership.
for(const o of catalogue.operations.filter(o=>o.table==='plan_versions')){
 const old=o.path,http=api.paths[old][o.method];const next=old.replace('/tenants/{tenantId}/','/platform/');
 delete api.paths[old][o.method];if(!Object.keys(api.paths[old]).length)delete api.paths[old];
 http.parameters=http.parameters.filter(p=>p.name!=='tenantId');api.paths[next]??={};api.paths[next][o.method]=http;o.path=next;
 o.audit_table='platform_audit_records';o.event_policy='No tenant outbox for global catalogue changes; immutable global audit plus authoritative offered projection; accepted tenant contracts keep pinned terms';
}
schema.extensions.push({table:'platform_audit_records',reason:'Atomic global identity/operator audit without fake tenant attribution; no private school payload'});
const tenantResources=new Set('organisations schools accounting_entities guardians policy_versions closure_requests data_requests retention_policy_versions legal_holds custom_field_definitions tenant_memberships invitations roles role_bindings delegation_grants ownership_recovery_cases support_access_sessions service_principals offline_devices sso_connections payer_accounts'.split(' '));
const operatorResources=new Set(['plan_versions']);
const entityOwners=new Set(['fees','payments','payroll','accounting']);
const guards=[
 {id:'G-SESSION',where:['client route','API middleware'],predicate:'Trusted provider issuer/signature/audience/token lifetime; active local session/security version; valid actor type',failure:'401; clear private UI context; never redirect an API response to HTML'},
 {id:'G-MEMBERSHIP',where:['API','worker'],predicate:'Current active membership in requested tenant, except explicitly bounded identity/public/provider/token routes',failure:'Safe 404 or known-context 403'},
 {id:'G-CONTEXT',where:['router','API','database'],predicate:'Tenant/school/entity context derives from current qualifying scope and owner parent chain; every submitted reference agrees',failure:'404/422; no effect or existence leak'},
 {id:'G-ACTION',where:['API','worker'],predicate:'Permission and target scope belong to the same eligible current binding; delegation ceiling and independent approval constraints hold',failure:'403/404; no mutation'},
 {id:'G-RELATION',where:['API','query','download','worker'],predicate:'Current teaching/borrower/payer/guardian/care/case/route/resident relationship selected by owner policy; no household/sibling inference',failure:'Safe denial or omitted row'},
 {id:'G-FIELD',where:['request validation','query serializer','export'],predicate:'Request authoring allowlist and each response field clearance; clinical/salary never inherited from owner/accounting roles',failure:'422 for forbidden input; omit unauthorized response fields'},
 {id:'G-CAPABILITY',where:['API','worker','client action preview'],predicate:'Exact owner.resource.action purchased and released; dependencies resolve; active/continuity/runoff scope permits this operation',failure:'403 capability reason; protected continuity uses explicit owner rule'},
 {id:'G-POLICY',where:['owner command'],predicate:'Applicable policy decision IDs approved for actual deployment; synthetic fixture policy applies only to isolated tests',failure:'409 POLICY_NOT_APPROVED'},
 {id:'G-WORKFLOW',where:['owner transaction'],predicate:'Exact allowed source/conditional target state, content version, independent approver and effective dates; posted/issued immutability',failure:'409 INVALID_TRANSITION or 412 STALE_VERSION'},
 {id:'G-RETRY',where:['API','owner transaction'],predicate:'Expected version plus stable request key/hash; same key returns original outcome; changed request conflicts',failure:'409 IDENTITY/IDEMPOTENCY conflict; no repeated effect'},
 {id:'G-AUDIT',where:['owner transaction'],predicate:'The protected owner mutation and its attributed audit record commit together; audit failure cannot leave an unaudited mutation',failure:'Rollback owner mutation and audit together; no successful unaudited outcome'},
 {id:'G-OBJECT',where:['upload link','scan','download'],predicate:'Owner resource authority, bound object/version/checksum/type/size, scan clean state and current purpose; no raw storage access',failure:'404/422; quarantine retained'},
 {id:'G-OPERATOR',where:['platform router','global owner policy'],predicate:'Current explicit platform_operator_binding for action; commercial membership does not confer school/clinical/salary access',failure:'403/404'},
 {id:'G-TOKEN',where:['public/applicant/payer adapter'],predicate:'Hash match, expiry, owner/version/audience/purpose, usage limit and exact obligation/application/document scope',failure:'Uniform expired/invalid token response with no child detail'},
 {id:'G-PROVIDER',where:['raw ingress adapter'],predicate:'Pinned signature/raw bytes/time/replay and merchant/connection mapping verified before durable acceptance',failure:'401/413/503; never acknowledge unpersisted verified outcome'},
 {id:'G-JOB',where:['worker','job status/retry/download'],predicate:'Source operation authority/purpose checked; owned job context; lease/fencing token and current discretionary actor reauthorization',failure:'Safe denial/fenced completion; waiting_external for unknown outcomes'}
];
const referenceConsumers={'F03.guardian_links':['students_list','guardians_list','students_view','guardians_view'],'F04.terms':['academic_years_list'],'F01.campus_accounting_assignments':['campuses_list','accounting_entities_list'],'F01.schools':['job_status','job_retry'],'F04.academic_years':['job_status','job_retry']};
Object.assign(referenceConsumers,{'F04.grades':['programmes_list','programmes_view'],'F04.sections':['programmes_list','programmes_view','grades_list','grades_view','academic_years_list','academic_years_view','campuses_list','campuses_view']});
referenceConsumers['F03.guardian_links'].push('object_upload','object_complete','object_download','object_content_put','object_content_get');
referenceConsumers['F03.guardian_links'].push('guardian_links_evidence_list');
referenceConsumers['F03.guardians']=['guardian_contacts_evidence_list','object_upload','object_complete','object_download','object_content_put','object_content_get'];
referenceConsumers['F03.guardians'].push('guardian_account_invitation_create','guardian_account_invitation_list','guardian_account_invitation_revoke');
referenceConsumers['F03.guardians'].push('guardian_account_cases','guardian_account_evidence','guardian_account_bind','guardian_account_bindings','guardian_account_revoke','guardian_account_renew');
for(const s of ui.screens){
 for(const id of referenceConsumers[s.id]||[])if(!s.operations.includes(id))s.operations.push(id);
 const name=s.id.split('.').slice(1).join('.'),t=tableBy.get(name);
 let area=operatorResources.has(name)?'platform':tenantResources.has(name)?'tenant':entityOwners.has(t.owner)?'entity':'school';
 const stem=name.replaceAll('_','-');
 s.area=area;s.route=area==='platform'?`/platform/${stem}`:area==='tenant'?`/tenants/:tenantId/admin/${stem}`:area==='entity'?`/tenants/:tenantId/entities/:entityId/${stem}`:`/tenants/:tenantId/schools/:schoolId/${stem}`;
 s.guards=['G-SESSION','G-MEMBERSHIP','G-CONTEXT','G-ACTION','G-FIELD','G-CAPABILITY',...(area==='platform'?['G-OPERATOR']:[])];
 s.roles=[...new Set(s.operations.flatMap(id=>catalogue.permissions.find(p=>p.key===operationBy.get(id)?.permission)?.roles||[]))];
 const createModel=api.components.schemas[name+'Create'];if(createModel)s.form_fields=s.form_fields.filter(f=>createModel.properties[f]);
 s.guard_role='UI visibility is advisory; API/owner guards are authoritative';
 s.route_variants={list:s.route,detail:s.route+'/:id',create:s.route+'/new',edit:s.route+'/:id/edit'};
 if(!s.operations.some(id=>operationBy.get(id)?.method==='post'&&!operationBy.get(id)?.workflow))delete s.route_variants.create;
 if(!s.operations.some(id=>operationBy.get(id)?.method==='patch'))delete s.route_variants.edit;
}
for(const name of ['children','attendance','balances','results'])if(!ui.portal_screens.some(s=>s.id==='portal.'+name))ui.portal_screens.push({id:'portal.'+name,route:name==='children'?'/family/children':'/family/children/:studentId/'+name,operations:['portal_'+name],fields:Object.keys(api.components.schemas['Portal'+({children:'Student',attendance:'Attendance',balances:'Balance',results:'Result'}[name])].properties)});
ui.portal_screens.find(s=>s.id==='portal.notices').operations.push('portal_acknowledge');
for(const s of ui.portal_screens){s.guards=['G-SESSION','G-MEMBERSHIP','G-CONTEXT','G-RELATION','G-FIELD','G-CAPABILITY'];s.states=Object.keys(ui.global_states);s.operation_deduplication='One shared typed client per operation ID';}
const authRoutes=[
 ['auth.login','/login',[],[],'Choose verified configured identity provider; start authorization-code flow with PKCE S256, state and nonce'],
 ['auth.callback','/auth/callback',[],[],'Validate single-use state/nonce/issuer; redeem code with verifier using pinned SDK; discard query secrets and unsafe return URL'],
 ['auth.session','/session', ['me','memberships'],['G-SESSION'],'Resolve global identity without assuming a school membership'],
 ['auth.tenant','/select-tenant',['memberships'],['G-SESSION'],'Select a currently authorized tenant; multiple memberships remain independent'],
 ['auth.school','/tenants/:tenantId/select-school',['access_context','guardian_account_invitation_claim'],['G-SESSION','G-MEMBERSHIP','G-CONTEXT'],'Select authorized school or entity workspace; enter an opaque invitation only for authenticated self-claim, without guardian disclosure or access grant'],
 ['auth.operator','/platform',['me'],['G-SESSION','G-OPERATOR'],'A current platform operator may choose platform workspace without any school membership; never grant operator status from directory email/domain'],
 ['auth.mfa','/auth/step-up',[],['G-SESSION'],'Provider-managed step-up; resume only original bound action and revalidate permission/version'],
 ['auth.denied','/access-denied',[],[],'Safe permission/support route; no hidden identifiers'],
 ['auth.expired','/session-expired',[],[],'Clear private data; preserve only safe opt-in drafts; restart login'],
 ['auth.logout','/logout',['session_logout'],['G-SESSION'],'Invalidate local/provider session as applicable; revoke tokens, cancel requests and clear caches/drafts']
].map(([id,route,operations,guards,behaviour])=>({id,route,operations,guards,behaviour,kind:'identity_provider_or_shell_flow',provider_gate:'D04/D29 pinned provider and logout/recovery contract'}));
const sharedRoutes=[
 ['platform.onboarding','/platform/onboarding',['platform_onboard'],['G-SESSION','G-OPERATOR','G-POLICY','G-RETRY']],
 ['shared.context','component://workspace-access',['access_context'],['G-SESSION','G-MEMBERSHIP']],
 ['commercial.plans','/tenants/:tenantId/commercial/plans',['offered_plans'],['G-SESSION','G-MEMBERSHIP']],
 ['shared.jobs','/tenants/:tenantId/tasks/:jobId',['job_status','job_retry'],['G-SESSION','G-MEMBERSHIP','G-JOB']],
 ['shared.upload','component://owner-upload',['object_upload','object_complete','object_content_put'],['G-SESSION','G-MEMBERSHIP','G-OBJECT']],
 ['shared.download','component://owner-download',['object_download','object_content_get'],['G-SESSION','G-MEMBERSHIP','G-OBJECT']],
 ['public.enquiry','/public/schools/:schoolId/enquiry',['public_enquiry'],['G-TOKEN','G-CAPABILITY']],
 ['public.page','/public/schools/:schoolId/pages/:id',['public_page'],['G-CAPABILITY']],
 ['public.verify','/verify/:token',['document_verify'],['G-TOKEN']],
 ['public.applicant','/applicant/:token',['applicant_view','applicant_accept'],['G-TOKEN','G-WORKFLOW']],
 ['public.payer','/pay/:token',['payer_view','payer_intent'],['G-TOKEN','G-RETRY']]
].map(([id,route,operations,guards])=>({id,route,operations,guards,kind:route.startsWith('component:')?'shared_component':'public_or_shared_route'}));
// Public enquiry has abuse/contact verification, not an existing capability token.
sharedRoutes.find(r=>r.id==='public.enquiry').guards=['G-CAPABILITY'];
sharedRoutes.find(r=>r.id==='public.enquiry').additional_guard='Bounded rate/abuse control, minimum fields and subsequent contact verification; no account or enrolment creation';
const sourceSharedRoutes=ui.shared_routes||[];
ui.auth_routes=authRoutes;ui.shared_routes=[...sourceSharedRoutes,...sharedRoutes.filter(r=>!sourceSharedRoutes.some(s=>s.id===r.id))];
const consumers=new Map(catalogue.operations.map(o=>[o.id,[]]));
for(const s of [...ui.screens,...ui.portal_screens,...authRoutes,...ui.shared_routes])for(const id of s.operations||[])consumers.get(id)?.push({id:s.id,kind:s.kind||'ui_screen',route:s.route});
for(const o of catalogue.operations){
 const list=consumers.get(o.id);
 if(!list.length&&o.id.endsWith('_webhook'))list.push({id:'provider.'+o.id,kind:'verified_provider_ingress',route:o.path});
 if(!list.length)throw Error(`Missing actual UI/service consumer: ${o.id}`);
 o.consumers=list;o.guards=['G-SESSION','G-MEMBERSHIP','G-CONTEXT','G-ACTION','G-FIELD',...(o.capability?['G-CAPABILITY']:[]),...(o.method!=='get'?['G-POLICY','G-RETRY','G-WORKFLOW']:[])];
 if(o.id==='me'||o.id==='memberships')o.guards=['G-SESSION'];
 if(o.id==='session_logout')o.guards=['G-SESSION','G-RETRY'];
 if(o.id==='platform_onboard'){o.guards=['G-SESSION','G-OPERATOR','G-ACTION','G-POLICY','G-RETRY'];o.operator_binding_roles=['operations','security'];o.audit_table='platform_audit_records';o.replay_contract='Global organisation onboarding_key_hash = SHA-256(actor,operation,key) unique; request_hash binds body/review/owner; unique verified review reference; no unknown-tenant command row';}
 if(['access_context','offered_plans'].includes(o.id))o.guards=['G-SESSION','G-MEMBERSHIP','G-CONTEXT'];
 if(o.id.startsWith('portal_'))o.guards=['G-SESSION','G-MEMBERSHIP','G-CONTEXT','G-RELATION','G-FIELD','G-CAPABILITY',...(o.method!=='get'?['G-RETRY','G-WORKFLOW']:[])];
 if(o.id.endsWith('_webhook'))o.guards=['G-PROVIDER'];
 if(['applicant_view','applicant_accept','payer_view','payer_intent','document_verify'].includes(o.id))o.guards=['G-TOKEN',...(o.method!=='get'?['G-RETRY','G-WORKFLOW']:[])];
 if(['public_page','public_enquiry'].includes(o.id))o.guards=['G-CAPABILITY'];
 if(o.id.startsWith('object_'))o.guards.push('G-OBJECT');if(o.id.startsWith('job_'))o.guards.push('G-JOB');
 if(o.table==='custom_field_values')o.guards.push('G-RELATION');
 if(operatorResources.has(o.table)){o.guards=['G-SESSION','G-OPERATOR','G-ACTION','G-FIELD',...(o.method!=='get'?['G-WORKFLOW','G-RETRY']:[])];o.operator_binding_roles=['approve','retire'].includes(o.id.split('_').pop())?['catalogue_approver']:['offer','view','list'].includes(o.id.split('_').pop())?['commercial','catalogue_approver']:['commercial'];}
 o.guards=[...new Set(o.guards)];
 const http=api.paths[o.path][o.method];http['x-guards']=o.guards;http['x-consumers']=list.map(c=>c.id);
 if(o.operator_binding_roles)http['x-operator-binding-roles']=o.operator_binding_roles;
 for(const code of ['400','401','403','404','409','412','422','429','503'])if(!http.responses[code])http.responses[code]={description:code==='412'?'Stale version; no owner effect':'Common safe platform error; adapter ingress keeps its signed-wire response contract',content:{'application/json':{schema:{$ref:'#/components/schemas/Error'}}}};
 const humanWrite=o.method!=='get'&&!o.id.endsWith('_webhook');
 if(humanWrite&&!http.parameters.some(p=>p.in==='header'&&p.name==='Idempotency-Key'))http.parameters.push({name:'Idempotency-Key',in:'header',required:true,schema:{type:'string',minLength:16,maxLength:100}});
 if(humanWrite&&o.path.includes('{id}')&&!http.parameters.some(p=>p.in==='header'&&p.name==='If-Match'))http.parameters.push({name:'If-Match',in:'header',required:true,schema:{type:'string',pattern:'^"[0-9]+"$'}});
 o.rbac_relations=relationFor(o.table||o.id);o.service_or_ui='One operation implementation/client; distinct scoped parent-child read paths are intentional views, not duplicate ledgers';
 if(o.id==='platform_onboard')o.rbac_relations='Current operations/security operator and independent verified ownership review bound to requested owner/company; no prior school membership; new organisation/owner scope only';
 if(o.method!=='get')o.evaluation=['authorized effect','forbidden role','wrong tenant','wrong school/entity','invalid payload/type','stale version','invalid transition','duplicate same key','changed same key','worker/provider uncertain outcome'];
 else o.evaluation=['authorized projection','forbidden role','wrong tenant','wrong relation','field masking','pagination','revoked authority'];
 if(o.id.endsWith('_webhook'))o.evaluation=['valid signed durable ingress','invalid signature/time/replay','wrong merchant/connection','duplicate provider identity','payload bound','durability failure','unknown/out-of-order source outcome'];
 if(['applicant_view','applicant_accept','payer_view','payer_intent','document_verify'].includes(o.id))o.evaluation=['valid scoped token','invalid/expired/revoked token','wrong bound resource/purpose','no forbidden data disclosure',...(o.method!=='get'?['single effect on repeat','changed key conflicts']:[])];
 if(['public_page','public_enquiry'].includes(o.id))o.evaluation=['approved public scope only','private/unpublished content denied','disabled public capability','abuse/payload bounds'];
 if(['me','memberships','access_context'].includes(o.id))o.evaluation=['valid trusted actor','bad issuer/audience/signature','expired/revoked session','other-user/context disclosure denied'];
 if(o.id==='session_logout')o.evaluation=['current session revoked','other user/session cannot be revoked','old bearer replay denied','provider session/logout failure visible','no automatic revoked-session recreation'];
 if(o.id==='platform_onboard')o.evaluation=['verified operator and ownership review','nonoperator/new unverified user denied','review bound to wrong owner denied','first owner bounded to new organisation','one effect on same key/review','changed-key body conflict','no partial organisation/membership/audit on failure'];
}
api.components.schemas.AsyncResult.properties.status.enum=['queued','running','completed','failed','cancelled','waiting_external'];
api.components.schemas.PublicReceipt.properties.resource_id={type:'string',format:'uuid'};
function boundDecimalSchemas(v){if(!v||typeof v!=='object')return;if(typeof v.pattern==='string'&&v.pattern.includes('[0-9]+')&&!v['x-range-validation']){const scale=Number(v.pattern.match(/\{1,(\d+)\}/)?.[1]||0);if(scale){v.pattern=v.pattern.replace('[0-9]+',`[0-9]{1,${20-scale}}`);v.maxLength=22;v['x-sql-precision']=20;v['x-sql-scale']=scale;}}for(const child of Object.values(v))boundDecimalSchemas(child);}
boundDecimalSchemas(api.components.schemas);
function relationFor(resource){
 const t=tableBy.get(resource);if(!t)return resource.startsWith('portal_')?'Verified current child purpose; payer authority separately for balances/receipts; eligible learner separately for submissions':'Explicit identity/job/object/token/provider scope as named by guard';
 if(resource==='custom_field_values')return 'Definition resolves target owner/resource; require that target record action/purpose and effective maximum of definition, target-resource and field classification; tenancy/admin permission cannot expose clinical/salary custom values';
 if(resource==='organisations')return 'Existing tenant route must bind organisations.id to validated tenantId and current organisation scope; no global organisation listing. New first tenant uses only verified platform_onboard';
 if(t.owner==='payroll')return 'Entity payroll binding and verified staff/run/employee path; no accountant/controller salary inheritance';
 if(t.owner==='accounting')return 'Accounting entity/account/period/journal path; payroll grants do not authorize journals';
 if(t.owner==='health')return 'Assigned purpose-bound care/clinical role or narrow incident-bound emergency grant; general ownership is insufficient';
 if(t.owner==='progress-support')return 'Explicit student support assignment/purpose; family only approved summary';
 if(t.owner==='transport')return 'Current route/trip/vehicle assignment; family only child service projection; pickup authority independent of portal/payer';
 if(t.owner==='boarding')return 'Assigned boarding unit/resident/bed; leave authority does not mark general attendance';
 if(t.owner==='meals')return 'Assigned service/menu/order and effective dietary instruction';
 if(t.owner==='attendance'||t.owner==='assessment'||t.owner==='learning')return 'Current section/subject/teaching assignment or approved scoped reviewer; student only own eligible published work';
 if(t.owner==='fees'||t.owner==='payments')return 'Assigned accounting entity and payer/obligation/merchant/charge path; guardianship alone does not grant money visibility';
 if(t.scope==='global')return t.columns.some(c=>c.name==='tenant_id')?'Owning tenant plus explicit identity/commercial operator exception as applicable':'Explicit global identity/catalogue/operator policy; no arbitrary tenant-global discovery';
 return 'Current same-binding tenant/school scope plus compatible owner parent path; separate field clearance';
}
// Lifecycle conditional branches are evidence obligations rather than undocumented exceptions.
const studentOwner={tables:['schools','policy_versions','policy_bindings','workflow_instances','command_requests','student_aliases','guardian_links','student_contact_authorities','objects','object_scan_results'],requirements:['Same binding authorizes student action, view and separate students.view.personal clearance; any scoped hard denial masks personal fields and forbids personal writes/search','Current scoped independently approved registry.identity/D11 profile defines collection fields and draft/active school states; no automatic privacy approval','New identity defaults prospect; school/reference/status/merge/login changes require separate owner workflows; retain previous legal/preferred names as personal aliases','Guard verified guardian/contact authority against identity evidence changes; reauthorize exact retries and return only original id/version receipt with no personal payload','Scoped bounded pagination/search and cursor context, typed dates, quotas, atomic owner/alias/audit/event/receipt and phone/deep-route/session clearing are evaluated']};
const guardianOwner={tables:['students','schools','guardians','guardian_contacts','guardian_links','guardian_user_bindings','guardian_access_grants','tenant_memberships','users','policy_versions','policy_bindings','workflow_instances','command_requests','audit_records','outbox_events','objects','object_scan_results'],requirements:[
 'Guardian contact/name/link fields require separate personal clearance on the same actual source action/view binding; scoped hard denial wins, contacts are not ordinary metadata',
 'Shared guardian scope derives from actual student links; an unlinked guardian needs organisation authority and a school route never substitutes for a verified relation',
 'Resolve current independent approved scoped D05/D11 policy and purpose/evidence/review rules; no fixture or startup approval, verified-account proof or membership is inferred from contact matches',
 'Only independently attributed active guardian links plus the exact current verified guardian_user_bindings membership permit a reviewed purpose grant; installing rows or contact verification alone grants no login/access/consent/payer role',
 'Grant intervals are finite where bounded, nonoverlapping per source/account and covered by link-local/member/verification intervals; explicit restrictions and mandatory review_on bound purpose, all parent revocations rechecked at use',
 'Retain immutable source identities and history; revoked grants cannot be revived, fresh account verification cannot silently restore older grants; expiry/timezone/merged-student/cross-tenant source negatives are tested',
 'Current capability, owner action, field and clean restricted evidence approval are required in addition to the internal relationship helper; no full clinical/safeguarding data from care_summary',
 'Atomic owner/child/binding/grant/audit/event/closed receipt with If-Match and current replay authority; no personal retry snapshot, child/profile mass assignment or privilege composition'
]};
for(const o of catalogue.operations.filter(o=>['guardians','guardian_contacts','guardian_links','guardian_user_bindings','guardian_access_grants'].includes(o.table))){o.implementation_prerequisites=guardianOwner;o.rbac_relations=guardianOwner.requirements.slice(0,4).join('; ');}
const collectionRequirements=['Guardian record create/edit requires organisation authority and separate same-binding personal clearance; collected children also require guardian_contacts.view.personal on that binding; restricted records require safeguarding_reviewer','School reads derive only from independently verified live student links with active parents and school-local dates; hard denials from any actual related school win for shared records, including retained links','Current independently approved organisation registry.guardians/D11 guardian_collection_v1 defines bounded contact kinds/purposes/count; no email-to-account inference or messaging permission','Contacts append only; normalized duplicates and primary conflicts fail atomically; contact_visibility immutable, legal name changes with retained verified identity require a reviewed proof workflow','Id/version-only registered receipt, current reauthorization before replay/effect, scoped cursor/search, typed closed child input, atomic contact/owner/audit/event/retry, web/phone/private-state clearing'];
for(const id of ['guardians_list','guardians_view','guardians_create','guardians_edit','guardians_guardian_contacts_list']){
 const o=operationBy.get(id);o.implementation_prerequisites={tables:guardianOwner.tables,requirements:collectionRequirements};o.rbac_relations=collectionRequirements.slice(0,2).join('; ');
}
for(const id of ['guardians_create','guardians_edit']){const o=operationBy.get(id);api.paths[o.path][o.method]['x-max-body-bytes']=393216;}
const linkCollectionRequirements=['Link scope derives from the actual immutable student school and guardian primary records; school actors need an already verified live same-school guardian relation, unlinked guardians require organisation authority','One binding carries link action/view/personal plus student and guardian view/personal; writes also require parent list rights/capabilities for typed selectors; all current parent and shared related-school hard denials win','Current independently approved scoped registry.guardian_links/D05 guardian_link_collection_v1 bounds relationships, school states and max_links_per_student; policy-bound evidence must be clean and internal','New links default pending and mint no family/messaging/account/purpose authority; ordinary edits are pending-only without retained proof; parent IDs immutable and nonnull authority evidence requires its restricted proof owner','Typed finite inclusive intervals, nonterminal pair overlap exclusion, retained quotas, minimal id/version receipts, atomic history/events and current replay authority are evaluated with deep-school/phone/private-state negatives'];
for(const id of ['guardian_links_list','guardian_links_view','guardian_links_create','guardian_links_edit']){const o=operationBy.get(id);o.implementation_prerequisites={tables:guardianOwner.tables,requirements:linkCollectionRequirements};o.rbac_relations=linkCollectionRequirements.slice(0,2).join('; ');}
const guardianPortal={tables:guardianOwner.tables,requirements:[
 'Guardian child discovery requires current authenticated membership and exact independently verified account/link/grant path with at least one current permitted purpose; a contact/email/family match or route student ID is not authority',
 'Evaluate purpose restrictions, finite review/link-local dates, parent revocations and current approved portal projection/capability from primary owners for every child; return only the approved child summary, never a staff student DTO or clinical/contact evidence',
 'Portal identity proof never assigns registrar/staff roles or bypasses field policy; sibling, other-account, other-tenant, merged, revoked and stale-context paths are tested on web and phone'
]};
operationBy.get('portal_children').implementation_prerequisites=guardianPortal;
for(const id of ['students_list','students_view','students_create','students_edit'])operationBy.get(id).implementation_prerequisites=studentOwner;
const activationRequirements={
 schools_activate:{tables:['organisations','academic_years','terms','campuses','accounting_entities','campus_accounting_assignments','policy_versions','policy_bindings','command_requests','workflow_instances','entitlement_grants','subscription_contracts','subscription_items','objects','object_scan_results','job_runs'],requirements:[
  'Resolve one current approved activation policy and exact decision/content versions from primary records; metadata-only D01 approval does not authorize activation',
  'Lock and verify the draft school, valid draft calendar and contained terms, eligible campus and active accounting entity with date-covered assignment; no circular requirement for an already active academic year',
  'Derive applicable charge categories and calendar completeness from approved domain rules; reject missing or unknown rules rather than inventing defaults',
  'Check current exact activation/action plus view capability and same-binding permissions before claim, before effect and on replay; no automatic entitlement or privilege grants',
  'Optional evidence resolves an authorized owner-bound clean object and pinned version; forbidden/missing/quarantined evidence fails without existence disclosure',
  'A future effective_on creates a durable fenced owner job and leaves school draft until due execution rechecks current policy, actor, version, scope and prerequisites',
  'Use school calendar timezone for the effective date; reject invalid/past dates and stale versions; audit, event, command receipt and scheduled job commit atomically',
  'Reject downstream usage or retained-history conflicts; ordinary PATCH remains unable to update status'
 ]},
 academic_years_activate:{tables:['schools','terms','policy_versions','policy_bindings','command_requests','workflow_instances','entitlement_grants','subscription_contracts','subscription_items','objects','object_scan_results','job_runs'],requirements:[
  'Require an active parent school and current independently approved calendar activation policy; draft-calendar editing approval is insufficient',
  'Lock exact draft year, school and contained terms; approved completeness/overlap rules determine readiness and cannot be inferred from row presence',
  'Use current exact action plus view capability and same-binding academic permissions; reauthorize at execution and same-key replay',
  'Optional evidence must be a real clean versioned object authorized through its owner; reject unknown/quarantined/foreign evidence',
  'A future effective_on queues fenced owner execution and keeps the year draft; due execution rechecks authority, policy, record version and parent status',
  'School-timezone date validation, retained-history/usage checks and immutable published calendar constraints precede an atomic status/audit/event/receipt effect',
  'Test prerequisite revocation, two concurrent activations, stale scheduled jobs and crash/retry recovery; no generic status PATCH'
 ]}
};
for(const [id,contract] of Object.entries(activationRequirements)){operationBy.get(id).implementation_prerequisites=contract;const op=operationBy.get(id);api.paths[op.path][op.method].responses['200'].headers={'X-Job-ID':{description:'Present for a scheduled activation; the returned owner record remains draft. Read job_status for completion.',schema:{type:'string',format:'uuid'}}};}
for(const w of wf.contracts){w.guards=operationBy.get(w.operation).guards;w.evaluation_task='API.'+w.operation;const activation=activationRequirements[w.operation];if(activation)w.preconditions.push(...activation.requirements);const guardian=operationBy.get(w.operation).implementation_prerequisites;if(guardian===guardianOwner)w.preconditions.push(...guardian.requirements);}
require('./academic-setup-contracts.cjs')({schema,api,catalogue,fieldPolicy,ui});
require('./evidence-transport-contracts.cjs')({schema,api,catalogue,fieldPolicy,ui});
require('./guardian-review-contracts.cjs')({schema,api,catalogue,ui});
require('./contact-review-contracts.cjs')({schema,api,catalogue,fieldPolicy,ui});
require('./link-lifecycle-contracts.cjs')({schema,api,catalogue,ui});
require('./account-invitation-contracts.cjs')({schema,api,catalogue,fieldPolicy});
require('./account-binding-contracts.cjs')({schema,api,catalogue,fieldPolicy});
require('./account-revocation-contracts.cjs')({schema,api,catalogue});
require('./account-renewal-contracts.cjs')({schema,api,catalogue,fieldPolicy});
require('./purpose-grant-contracts.cjs')({api,catalogue,ui});
require('./employee-access-contracts.cjs')({api,catalogue,ui});
require('./employee-invitation-contracts.cjs')({api,catalogue,ui,schema,fieldPolicy});
require('./enrolment-lifecycle-contracts.cjs')({api,catalogue,ui});
require('./school-erp-phase1-contracts.cjs')({api,catalogue,ui});
require('./local-credentials-contracts.cjs')({api,catalogue,ui});
require('./platform-local-account-contracts.cjs')({api,catalogue,ui});
require('./local-mfa-contracts.cjs')({api,catalogue,ui});
require('./school-local-account-contracts.cjs')({api,catalogue,ui});
require('./school-local-reset-contracts.cjs')({api,catalogue,ui});
require('./platform-access-profile-contracts.cjs')({api,catalogue,ui});
operationBy.clear();for(const o of catalogue.operations)operationBy.set(o.id,o);
const policies=catalogue.permissions.map(p=>({key:p.key,eligible_roles:p.roles,principal_types:p.principal_types||['authenticated_human'],relation:p.scope,guard:p.guard_contract||'G-ACTION',default_assignment:'deny unless specifically bound/proven; never grant all catalogue keys to a module role',independent_approval:!!p.independent_approval}));
const routes=[...ui.screens.map(s=>({id:s.id,route:s.route,variants:s.route_variants,guards:s.guards,operations:s.operations})),...ui.portal_screens,...authRoutes,...ui.shared_routes];
save('route-guards.json',{guards,routes,API_authoritative:true,client_visibility_not_authority:true});save('api-consumption.json',{operations:catalogue.operations.map(o=>({id:o.id,method:o.method,path:o.path,consumers:o.consumers,guards:o.guards,permission:o.permission,relations:o.rbac_relations,request:o.request,response:o.response}))});save('rbac-matrix.json',{policies,operator_alias:'platform_commercial is a UI template only; backend validates platform_operator_bindings.role',operator_action_roles:{create:['commercial'],edit:['commercial'],approve:['catalogue_approver'],offer:['commercial','catalogue_approver'],retire:['catalogue_approver'],view:['commercial','catalogue_approver'],list:['commercial','catalogue_approver']},unassigned_authenticated_user:'Can resolve own identity only; no school membership or operator grants implied'});
const scopeProjection={type:'object',additionalProperties:false,required:['scope_kind','school_id','campus_id','entity_id','permission_keys'],properties:{scope_kind:{enum:['organisation','school','campus','entity']},school_id:{type:['string','null'],format:'uuid'},campus_id:{type:['string','null'],format:'uuid'},entity_id:{type:['string','null'],format:'uuid'},permission_keys:{type:'array',maxItems:10000,items:{type:'string',maxLength:100}}}};
api.components.schemas.AccessContext.properties.bindings={type:'array',maxItems:1000,items:{...scopeProjection,required:scopeProjection.required.concat(['binding_id','module_keys','field_grants','max_amount','currency']),properties:{...scopeProjection.properties,binding_id:{type:'string',format:'uuid'},module_keys:{type:'array',maxItems:24,uniqueItems:true,items:{type:'string',pattern:'^F(?:0[1-9]|1[0-9]|2[0-4])$'}},field_grants:{type:'array',maxItems:10000,items:{type:'string',maxLength:150}},max_amount:{type:['string','null'],pattern:'^[0-9]{1,12}(?:\\.[0-9]{1,8})?$'},currency:{type:['string','null'],pattern:'^[A-Z]{3}$'}}}};
api.components.schemas.AccessContext.properties.scope_denials={type:'array',maxItems:1000,items:scopeProjection};
api.components.schemas.AccessContext.properties.capability_grants={type:'array',maxItems:10000,items:{type:'object',additionalProperties:false,required:['key','school_id','state'],properties:{key:{type:'string',maxLength:150},school_id:{type:['string','null'],format:'uuid'},state:{enum:['trial','active','grace']}}}};
api.components.schemas.AccessContext.required.push('bindings','scope_denials','capability_grants','field_grants','auth_level');
api.components.schemas.Error.properties.code.enum.push('INVALID_LOGIN','ACCOUNT_NOT_LINKED','AUTH_NOT_CONFIGURED','FEATURE_NOT_IMPLEMENTED','METHOD_NOT_ALLOWED','CONFLICT','UNAVAILABLE');
const logoutHttp=api.paths['/api/v1/me/logout'].post;
logoutHttp.parameters.push({name:'Origin',in:'header',required:true,schema:{type:'string'},description:'Exact configured web origin for browser cookie writes'},{name:'X-Requested-With',in:'header',required:true,schema:{const:'MySchool',type:'string'}});
const onboardingHttp=api.paths['/api/v1/platform/organisations/onboard'].post;onboardingHttp.parameters.push({name:'Origin',in:'header',required:true,schema:{type:'string'}},{name:'X-Requested-With',in:'header',required:true,schema:{const:'MySchool',type:'string'}});
onboardingHttp.requestBody={required:true,content:{'application/json':{schema:{$ref:'#/components/schemas/OnboardOrganisationInput'}}}};
logoutHttp.responses['200'].headers={'X-Provider-Logout-URL':{description:'Optional provider logout redirect; local revocation already committed',schema:{type:'string',format:'uri'}}};
api.components.securitySchemes.browserSession={type:'apiKey',in:'cookie',name:'__Host-myschool_session',description:'Opaque server session; localhost HTTP uses myschool_session. Browser writes require approved Origin/custom header and idempotency.'};
for(const id of ['me','memberships','session_logout','access_context','platform_onboard']){const o=operationBy.get(id);api.paths[o.path][o.method].security=[{browserSession:[]}];}
for(const table of ['schools','campuses','accounting_entities','academic_years','terms','campus_accounting_assignments'])for(const action of ['list','view','create','edit']){
 const o=operationBy.get(table+'_'+action),http=api.paths[o.path][o.method];http.security=[{browserSession:[]}];
 if(action!=='view'){o.additional_capabilities=[o.capability.slice(0,o.capability.lastIndexOf('.')+1)+'view'];http['x-additional-capabilities']=o.additional_capabilities;}
 if(['create','edit'].includes(action))http.parameters.push({name:'Origin',in:'header',required:true,schema:{type:'string'}},{name:'X-Requested-With',in:'header',required:true,schema:{type:'string',const:'MySchool'}});
 for(const status of ['200','201'])if(http.responses[status]&&action!=='list')http.responses[status].headers={ETag:{description:'Owner row version for view/create/edit; send unchanged as If-Match on edit',schema:{type:'string',pattern:'^"[0-9]+"$'}}};
 if(['campuses','academic_years','terms','campus_accounting_assignments'].includes(table)&&action==='list')http.parameters.push({name:'school_id',in:'query',schema:{type:'string',format:'uuid'},description:'Restrict the current authorized projection to one school; does not grant access'});
 if(table==='terms'&&action==='list')http.parameters.push({name:'academic_year_id',in:'query',schema:{type:'string',format:'uuid'},description:'Current authorized parent calendar filter'});
 http['x-implementation-stage']=['academic_years','terms'].includes(table)?'Draft calendar authoring: setup.calendar/D09 approved policy; academic-structure capabilities; current same-binding school action/field scope; active-calendar and parent changes require reviewed impact commands':table==='campus_accounting_assignments'?'Future dated assignments: setup.campus_accounting/D06 approved policy; one organisation binding covers campus and entity; references/category immutable; current/past changes require finance impact commands':'metadata setup; current permission+field in one scope binding, current capability; writes require approved setup.metadata policy; campus parent and entity currency changes require later dependency migration';
}
api.components.schemas.Error.properties.code.enum.push('VERSION_MISMATCH','DEPENDENT_CHANGE_REQUIRED','RETRY_REQUIRED','CAPACITY_EXCEEDED');
for(const suffix of ['Create','Update','Read'])api.components.schemas['terms'+suffix].properties.sequence.minimum=1;
save('implementation-schema.json',schema);save('openapi.json',api);save('operations.json',catalogue);save('modules-ui.json',ui);save('workflow-contracts.json',wf);
fieldPolicy.dynamic_rules=[{table:'custom_field_values',effective_classification:'maximum restriction of table field, definition sensitivity and target resource owner classification',required_access:'Target owner action/relation/purpose AND definition scope AND field clearance',forbidden:'Relabeling or generic tenancy grants cannot declassify clinical/salary data'},{table:'objects',effective_classification:'maximum restriction of object classification and linked owner source',required_access:'Current owner resource relation, scan/retention state and sensitivity policy'}];save('field-policy.json',fieldPolicy);
const events=read('events.json');events.events=events.events.filter(e=>!e.source_workflow?.startsWith('plan_versions.'));events.events.push({type:'F23.job_runs.retry.v1',producer:'jobs',source_workflow:null,source_operation:'job_retry',source_kind:'shared_operation',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Per tenant/job version under current owner transaction',atomic:'Job requeue, command receipt, verifiable audit and minimal event commit together',consumers:['authorized job projections'],privacy:'Minimal job ID/version and authorized source-school context; no request reason, policy contents or provider credentials',emission:'One event for an accepted new retry; exact-key replay emits none'});
events.events.push({type:'F02.tenant_memberships.create.v1',producer:'identity',source_workflow:null,source_operation:'school_local_account_issue',source_kind:'school_account_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact new membership version under current owner transaction',atomic:'User, temporary verifier, unprivileged membership, issue receipt, tenant/global audit and minimal event commit together',consumers:['authorized current school staff access projections'],privacy:'Membership ID/version and school only; no name, username, password, verifier or identity proof',emission:'New account only; exact-key replay emits none'});
events.events.push({type:'F02.local_credentials.reset.v1',producer:'identity',source_workflow:null,source_operation:'school_local_password_reset',source_kind:'school_account_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact credential version after reset under current owner transaction',atomic:'Temporary verifier, credential/user security versions, session revocation, reset receipt, tenant/global audit and minimal event commit together',consumers:['authorized current school identity projections'],privacy:'Credential ID/version and school only; no username, password, verifier or factor secret',emission:'New reset only; exact-key replay emits none'});
for(const table of ['schools','campuses','accounting_entities','academic_years','terms','campus_accounting_assignments','students','enrolments','guardians','guardian_links','guardian_contacts','programmes','grades','sections'])for(const action of table==='guardian_contacts'?['create']:['create','edit']){
 const parent=table==='guardian_contacts'?'guardians':table,o=operationBy.get(parent+'_'+action),type=o.module+'.'+table+'.'+action+'.v1';
 if(!events.events.some(e=>e.type===type))events.events.push({type,producer:tableBy.get(table).owner,source_workflow:null,source_operation:parent+'_'+action,source_operations:table==='guardian_contacts'?['guardians_create','guardians_edit']:[parent+'_'+action],source_kind:table==='guardian_contacts'?'owned_child_collection':'owner_operation',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Per tenant/aggregate version under owner and registry/audit locks',atomic:'Owner/child changes, audit, outbox and closed retry receipt commit together',consumers:['authorized current owner projections'],privacy:'Owner IDs/version/state and authorized school/entity context only; no identity/contact values or receipt snapshots',emission:'Persistent change only; no-op or exact-key replay emits none'});
}
for(const [table,action,operation] of [['object_uploads','create','object_upload'],['objects','finalize','object_content_put'],['objects','scan-start','object_complete'],['objects','scan','object_complete']])events.events.push({type:'F10.'+table+'.'+action+'.v1',producer:'storage',source_workflow:null,source_operation:operation,source_kind:'restricted_evidence_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact object/source version; scan attempt fenced by durable command and object versions',atomic:'Object/source/scan, HMAC audit, declared event and owner command result share a transaction',consumers:['authorized evidence projections'],privacy:'IDs/version/state and authorized school only; no storage keys, checksum, tokens, filename, scanner text or proof values',emission:'Persistent state changes only; exact replay and downloads emit no domain event'});
events.events=events.events.filter(e=>e.type!=='F03.guardian_links.verify.v1');events.events.push({type:'F03.guardian_links.verify.v1',producer:'students',source_workflow:'guardian_links.verify',source_operation:'guardian_links_verify',source_kind:'independent_proof_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact verified link version',atomic:'Link proof, audit, event and closed command receipt commit together',consumers:['authorized source projections'],privacy:'Link ID/version/state and actual school only; no evidence, reason or verifier IDs',emission:'One event for a new verification; exact replay emits none'});
events.events=events.events.filter(e=>e.type!=='F03.guardian_contacts.verify.v1');events.events.push({type:'F03.guardian_contacts.verify.v1',producer:'students',source_workflow:'guardians.verify-contact',source_operation:'guardians_verify-contact',source_kind:'independent_contact_proof_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact verified contact version',atomic:'Contact/proof/audit/event/closed command receipt commit together',consumers:['authorized contact projections'],privacy:'ID/version only; no contact value, evidence, reason or verifier IDs',emission:'New verification only; exact replay emits none'});
const grantRevokeEvent=events.events.find(e=>e.type==='F03.guardian_access_grants.revoke.v1');grantRevokeEvent.source_operations=['guardian_access_grants_revoke','guardian_links_restrict','guardian_links_revoke','guardian_account_revoke'];grantRevokeEvent.atomic='Purpose invalidation and link/account lifecycle owner/audit/event/closed receipt share one transaction';
for(const [action,operation] of [['create','guardian_account_invitation_create'],['claim','guardian_account_invitation_claim'],['revoke','guardian_account_invitation_revoke']])events.events.push({type:'F03.guardian_account_invitations.'+action+'.v1',producer:'students',source_workflow:null,source_operation:operation,source_kind:'private_account_invitation_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact invitation version',atomic:'Invitation/claim/command/audit/event commit together',consumers:['authorized invitation projections'],privacy:'Invitation ID/version/state only; no guardian/contact/member/session hashes/codes or reason',emission:'Persistent transition only; exact replay emits none'});
events.events.push({type:'F03.guardian_user_bindings.bind.v1',producer:'students',source_workflow:null,source_operation:'guardian_account_bind',source_kind:'independent_identity_binding_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact new account binding version',atomic:'Binding/proof/private command/audit/event commit together',consumers:['authorized binding projections'],privacy:'Binding ID/version/state only; no account labels, claim/source/member/evidence/verifier IDs or reason',emission:'New reviewed binding only; exact replay emits none'});
events.events.push({type:'F03.guardian_user_bindings.revoke.v1',producer:'students',source_workflow:null,source_operation:'guardian_account_revoke',source_kind:'account_revocation_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact revoked binding version',atomic:'Binding/purpose invalidation/history/audit/events/command receipt commit together',consumers:['authorized binding projections'],privacy:'Binding ID/version/state only; no account/member/evidence/source IDs or reason',emission:'New revocation only; exact replay emits none'});
events.events.push({type:'F03.guardian_user_bindings.renew.v1',producer:'students',source_workflow:null,source_operation:'guardian_account_renew',source_kind:'active_account_proof_renewal_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact renewed active binding version',atomic:'Binding/append-only proof generation/audit/event/closed command receipt commit together',consumers:['authorized binding projections'],privacy:'Binding ID/version/state only; no account/member/evidence/source IDs or reason',emission:'New active proof generation only; exact replay emits none'});
for(const [action,operation]of [['grant','employee_role_grant'],['revoke','employee_role_revoke']]){
 events.events=events.events.filter(e=>e.type!=='F02.role_bindings.'+action+'.v1');
 events.events.push({type:'F02.role_bindings.'+action+'.v1',producer:'authorisation',source_workflow:null,source_operation:operation,source_kind:'bounded_school_access_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact school binding version',atomic:'Binding and member access invalidation, audit, event and closed command receipt commit together',consumers:['authorized current school access projections'],privacy:'Binding ID/version and school only; no member labels, provider identity or policy/reason values',emission:'New grant/revocation only; exact replay emits none'});
}
const directRoleGrant=events.events.find(e=>e.type==='F02.role_bindings.grant.v1');
directRoleGrant.source_operations=['employee_role_grant','employee_direct_role_grant'];
events.events.push({type:'F02.school_employee_role_sets.update.v1',producer:'authorisation',source_workflow:null,source_operation:'employee_role_selection_save',source_kind:'school_role_selection_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact school role-set version',atomic:'Explicit role selection, audit, event and closed retry receipt commit together',consumers:['authorized current school employee-access projections'],privacy:'Role-set ID/version and school only; no role contents, staff labels, reasons or account identities',emission:'Persisted configuration changes only; exact-key replay emits none'});
for(const [module,table,action,producer,operation]of [
 ['F02','employee_access_invitations','invite','authorisation','employee_invitation_issue'],
 ['F02','employee_access_invitations','accept','authorisation','employee_invitation_accept'],
 ['F02','employee_access_invitations','revoke','authorisation','employee_invitation_revoke'],
 ['F05','staff_profiles','create','workforce','employee_invitation_accept'],
 ['F05','staff_user_bindings','bind','workforce','employee_invitation_accept']
]){
 events.events=events.events.filter(e=>e.type!==module+'.'+table+'.'+action+'.v1');
 events.events.push({type:module+'.'+table+'.'+action+'.v1',producer,source_workflow:null,source_operation:operation,source_kind:'reviewed_employee_invitation_owner',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Exact source version',atomic:'Invitation/staff/account binding, member invalidation, audit, event and closed receipt commit together',consumers:['authorized employee source projections'],privacy:'Resource ID/version/state and school only; no legal names, account labels, provider/session/policy IDs or reason',emission:'New transition only; exact replay emits none'});
}
for(const type of ['F05.staff_profiles.create.v1','F05.staff_user_bindings.bind.v1']){
 const event=events.events.find(e=>e.type===type);
 event.source_operations=['employee_invitation_accept','employee_direct_role_grant'];
 event.source_operation='employee_direct_role_grant';
 event.source_kind='bounded_school_direct_employee_owner';
 event.atomic='Direct role assignment or reviewed invitation acceptance, staff association, audit, event and closed receipt commit together';
}
for(const [module,table,actions,producer]of [
 ['F06','attendance_sessions',['generate','mark','submit','correct'],'attendance'],
 ['F09','assessments',['create','edit','enter-results','review','publish','correct'],'assessment'],
 ['F07','fee_items',['create','edit','retire'],'fees'],
 ['F07','fee_assignments',['create','generate','cancel'],'fees'],
 ['F07','student_charges',['cancel'],'fees'],
 ['F08','fee_payments',['record','reverse'],'payments']
])for(const action of actions){
 const type=module+'.'+table+'.'+action+'.v1';
 if(!events.events.some(e=>e.type===type))events.events.push({type,producer,source_workflow:null,source_operation:table+'_'+action,source_kind:'owner_operation',payload_schema:'Payload_outbox_events_minimal_payload',sequence:'Per tenant/aggregate version under owner and registry/audit locks',atomic:'Owner mutation, audit, minimal outbox event and closed command receipt commit together',consumers:['authorized current owner projections'],privacy:'Owner ID/version/state and authorized school only; no student names, marks, fee amounts, payer values, contact values, reasons or receipt data',emission:'One event for a committed owner state change; validation failure, no-op and exact-key replay emit none'});
}
events.global_catalogue_policy='Platform catalogue changes commit platform_audit_records atomically and use current offered projections; never invent a tenant event or mutate pinned accepted contracts';save('events.json',events);
const columnCards=[],relations=[],logicalReferences=[];
const nonFkRules={
 'platform_audit_records.resource_id':['retained_typed_reference','Registered global identity/catalogue/operator subject; no school record payload; optional affected tenant only under explicit operator scope'],
 'platform_audit_records.correlation_id':['correlation_identity','Server-generated global orchestration identity; no tenant resource grant'],
 'audit_records.resource_id':['retained_typed_reference','resource_type resolves a registered owner resource; creation validates tenant/owner; retained evidence survives approved deletion'],
 'audit_records.correlation_id':['correlation_identity','Server-generated request/workflow identity; not a grant or resource locator'],
 'handover_tasks.source_id':['typed_reference','source_type and owner_module select registered source; task authority and source tenant/employment relationship verified'],
 'service_contracts.source_id':['typed_reference','kind/source_owner selects registered transport/boarding/meal/material/learning source; student/payer/date agree'],
 'document_issuance_requests.source_id':['versioned_typed_reference','source_module selects approved result/receipt/payslip source; source_version and approved snapshot pinned'],
 'projection_checkpoints.aggregate_id':['projection_identity','projection_key selects registered aggregate owner; NULL means one aggregate-independent checkpoint and is NULLS NOT DISTINCT'],
 'external_mappings.local_id':['typed_reference','connection authority + owner_module/resource_type select registered target; target tenant matches connection; no arbitrary write bypass'],
 'transfer_import_items.target_local_id':['typed_reference','target_owner and validated manifest source_reference determine resource type; local tenant must be destination; only owner import assigns result'],
 'outbox_events.event_id':['event_identity','Unique owner event identity within tenant; producer/aggregate source committed atomically'],
 'outbox_events.aggregate_id':['typed_reference','aggregate_type selects registered owner; owner validates tenant and sequence; minimal retained envelope grants no read authority'],
 'outbox_events.correlation_id':['correlation_identity','Server-generated orchestration identity; no resource authorization'],
 'outbox_events.causation_id':['causation_identity','Optional originating event/command identity; never a cross-tenant disclosure link'],
 'inbox_events.source_event_id':['causation_identity','Optional original upstream causation identity only; local consumed identity is event_id FK. Must not duplicate/replace that FK or grant source access'],
 'job_runs.claim_token':['worker_fencing_token','Opaque server-generated lease generation; compare at checkpoint/completion; never user-authorable'],
 'legal_holds.resource_id':['optional_typed_reference','resource_type/category select hold scope; NULL is category-scoped hold under approved tenant data authority; lock/recheck before purge'],
 'custom_field_values.resource_id':['typed_reference','definition.owner_module/resource_type selects registered owner; owner action and maximum resource/field sensitivity apply; cannot relabel clinical/salary as general data'],
 'command_requests.result_resource_id':['retained_typed_reference','result_resource_type set from exact successful operation owner; stable request key replays safe result only after current authorization'],
 'import_rows.result_resource_id':['typed_reference','result_resource_type from approved batch kind and owner command; import result never grants student/guardian authority']
};
for(const t of schema.tables){
 for(const c of t.columns){const field=fieldPolicy.tables.find(p=>p.table===t.name).fields.find(f=>f.name===c.name);columnCards.push({id:t.name+'.'+c.name,table:t.name,column:c.name,sql_type:c.type,nullable:c.nullable,default:c.default===undefined?{kind:'none'}:{kind:'database',value:c.default},allowed_values:c.allowed_values||null,primary_key:t.primary_key.includes(c.name),unique_rules:t.unique_rules.filter(u=>u.columns.includes(c.name)),foreign_keys:t.foreign_keys.filter(f=>f.columns.includes(c.name)).map(f=>({columns:f.columns,target:f.referenced_table,target_columns:f.referenced_columns})),classification:field.classification,read_permission:field.read_permission,retention_category:field.retention,write_rule:field.write,checks:t.implementation_constraints.filter(x=>x.expression?.includes(c.name)),payload_schema:c.payload_schema||null,task:'DB.'+t.name,evaluation:['correct SQL/DTO type','required/null/default behaviour','range/precision/enum/length','authoring/read/export visibility','retention/hold/migration mapping'],status:'not_implemented',evidence:[]});}
 for(const c of t.columns.filter(c=>c.type==='uuid'&&!['id','tenant_id'].includes(c.name)&&!t.foreign_keys.some(f=>f.columns.includes(c.name)))){const id=t.name+'.'+c.name;const rule=nonFkRules[id];if(!rule)throw Error('Undocumented UUID reference '+id);logicalReferences.push({id,kind:rule[0],validation:rule[1],task:'DB.'+t.name,guards:['G-CONTEXT','G-ACTION','G-FIELD'],nullable:c.nullable,acceptance:['Only registered owner context accepted','Wrong-tenant/resource type cannot grant access','Owner-generated identities cannot be mass-assigned','Retention/replay behaviour matches kind'],status:'not_implemented',evidence:[]});}
 t.foreign_keys.forEach((f,i)=>relations.push({id:`${t.name}.FK.${i+1}`,source_table:t.name,source_columns:f.columns,target_table:f.referenced_table,target_columns:f.referenced_columns,on_delete:f.on_delete,on_update:f.on_update,optional:f.columns.some(n=>t.columns.find(c=>c.name===n).nullable),tenant_compatible:t.scope==='tenant'&&tableBy.get(f.referenced_table).scope==='tenant'?f.columns.includes('tenant_id')&&f.referenced_columns.includes('tenant_id'):true,school_entity_rule:relationFor(t.name),source_task:'DB.'+t.name,target_task:'DB.'+f.referenced_table,acceptance:['valid parent accepted','missing parent rejected','wrong tenant rejected where scoped','incompatible school/entity rejected','referenced history cannot cascade-delete','nullable optional target handled without widening scope'],status:'not_implemented',evidence:[]}));
}
for(const c of columnCards){c.api_bindings=Object.entries(api.components.schemas).filter(([name,model])=>model.properties?.[c.column]&&(name===c.table+'Read'||name===c.table+'Create'||name===c.table+'Update'||name===c.table+'ChildInput'||name.endsWith('_'+c.table+'AuthorInput'))).map(([name,model])=>({schema:name,property:c.column,direction:name.endsWith('Read')?'authorized_response':'explicit_owner_input',json_type:model.properties[c.column],required:(model.required||[]).includes(c.column)}));c.exposure=c.api_bindings.length?'Named DTO bindings; only operation references expose a DTO':'System/owner-only field; no generic API authoring or projection';}
for(const r of relations){const t=tableBy.get(r.source_table);const sourceUnique=[t.primary_key,...t.unique].some(key=>key.length===r.source_columns.length&&key.every(n=>r.source_columns.includes(n)));r.cardinality=sourceUnique?'source 0/1 to parent 1; unique source reference':'source many to parent 1';r.null_semantics=r.optional?'Optional parent: SQL MATCH SIMPLE; owner state rule still enforces required references for applicable states':'Required parent; no nullable escape';}
save('schema-review-inventory.json',{tables:schema.tables.map(t=>({name:t.name,scope:t.scope,owner:t.owner,feature:t.feature,task:'DB.'+t.name,primary_key:t.primary_key,unique:t.unique_rules,columns:t.columns.map(c=>t.name+'.'+c.name),relations:relations.filter(r=>r.source_table===t.name).map(r=>r.id),writer:trace.tables.find(x=>x.table===t.name)})),columns:columnCards,relations,logical_references:logicalReferences});
const tasks=[];
function task(id,title,owner,depends_on,targets,acceptance,kind='implementation'){tasks.push({id,title,owner_role:owner,assigned_to:null,kind,status:'planned',depends_on:[...new Set(depends_on)],targets,acceptance,required_evidence:['source/migration references','test IDs and observed expected/actual results','build/contract hashes','reviewer/date'],evidence:[],completed_at:null,reviewed_by:null});}
const foundation=[
 ['BASE.contracts','Pin and independently validate contract versions','engineering',[],['No duplicate IDs or broken refs','OpenAPI standards parser and SQL migration validation installed before runtime sign-off']],
 ['BASE.identity','Managed login, callback, token validation, MFA, recovery and logout','security',['BASE.contracts'],['L01–L09 login journey passes','Bad state/nonce/issuer/audience, expired/replayed code and unsafe return URL rejected']],
 ['BASE.isolation','Tenant/school/entity context and RLS','security',['BASE.identity'],['Two tenants and same-tenant separate schools cannot leak through reads/writes/jobs/downloads','Connection reuse without context fails closed']],
 ['BASE.rbac','Role bindings, relations, field policies and API guards','security',['BASE.isolation'],['Denied role/relationship and cross-binding privilege composition fail','Salary/clinical duties remain isolated']],
 ['BASE.transactions','Locks, constraints, versioning and audit','engineering',['BASE.rbac'],['Atomic owner effects; concurrency/approval/immutable history invariants','Audit chain verifies against external anchor']],
 ['BASE.retry','Command deduplication, jobs, fencing and unknown outcomes','engineering',['BASE.transactions'],['Duplicate/changed-key and crash cases C01–C06/C10 pass']],
 ['BASE.objects','Quarantine, scanning and authorized versioned storage','security',['BASE.rbac','BASE.retry'],['Pending/malicious objects never accessible','Revoked/high-sensitivity download denied']],
 ['BASE.client','Typed client, context clearing and standard UI failure states','frontend',['CLIENT.stack','BASE.identity','BASE.rbac'],['Clients generated from approved OpenAPI','No hidden data/action in DOM or cache after context/revocation']],
 ['BASE.providers','Pinned adapters and sandbox wire contracts','integration',['BASE.retry'],['Selected provider signature/lookup/replay/rotation/exit fixtures','Unknown outcomes cannot trigger replacements']],
 ['BASE.migration','Dry run, source mapping, reconciliation and cutover','data_owner',['BASE.objects','BASE.transactions'],['Batch/row outcomes reconcile; reruns cannot duplicate or activate access']],
 ['BASE.recovery','Isolated restore, current revocation/erasure and provider reconciliation','operations',['BASE.retry','BASE.objects'],['C08 recovery and agreed document 06 RPO/RTO achieved']],
 ['BASE.release','Staged activation, observability and compatibility','operations',['BASE.contracts','BASE.recovery','CLIENT.web','CLIENT.portable','CLIENT.mobile-gate','MEMORY.checkpoint'],['Approved module gates, alerts/runbooks and mixed-version compatibility evidence']]
];
foundation.push(
 ['CLIENT.stack','Pin runtime, web/API frameworks and toolchain','engineering',[],['ADR-003 pins versions, locks, migration/test tooling and deployment before scaffolding']],
 ['CLIENT.web','Responsive web and device acceptance','frontend',['CLIENT.stack','BASE.client'],['360px/desktop, zoom, keyboard/touch and phone evidence','ADR-004 pins browsers/devices/locales and measured performance budgets']],
 ['CLIENT.portable','Separate typed transport and environment adapters','engineering',['CLIENT.stack','BASE.client'],['No client DB access; browser storage/navigation/files separate','Backend remains authorization/calculation authority']],
 ['CLIENT.mobile-gate','Record optional native/PWA activation boundary','product',['CLIENT.portable'],['Web first; no implicit native/offline scope','Later activation defines auth/storage/deep-link/push/lifecycle/upload/compatibility acceptance']],
 ['MEMORY.checkpoint','Maintain project decisions and session handoff','engineering',[],['Sessions record changes, actual results, blockers and next action','Reviewed brain snapshot matches; no secrets/private records']]
);
for(const[id,title,owner,deps,acceptance]of foundation)task(id,title,owner,deps,[],acceptance);
tasks.find(t=>t.id==='BASE.retry').acceptance.push('Every owner saved-result profile matches the registered JSON envelope and decodes only authorized known keys; preserve legacy replay behavior through explicit compatibility/migration, never expose a raw personal snapshot');
tasks.find(t=>t.id==='BASE.retry').acceptance.push('Released owner profiles reject wrong owner/tenant/parent, duplicate/unknown/missing keys, invalid/null types and future versions; generic command reads/exports never disclose stored outcome or immutable request JSON; delayed completion preserves the original authorized replay body');
for(let n=1;n<=32;n++)task('DEC.D'+String(n).padStart(2,'0'),'Approve applicable decision D'+String(n).padStart(2,'0'),'named decision owner',['BASE.contracts'],['D'+String(n).padStart(2,'0')],['Dated option/rationale/approver/effective scope/evidence recorded','Unapproved affected live capability stays disabled'],'approval');
for(const t of schema.tables)task('DB.'+t.name,'Implement and verify '+t.name+' columns, keys and relationships',t.owner,['BASE.contracts','BASE.isolation'],[t.name,...t.columns.map(c=>t.name+'.'+c.name)],['Every inventory column and FK has migration and observed positive/negative evidence','Owner/typed scope/history/enum/date/money/null/index contracts enforced','No uncontrolled duplicate identity/ledger; up/down or forward migration reviewed']);
for(const o of catalogue.operations){
 const t=tableBy.get(o.table),related=['me','memberships','session_logout'].includes(o.id)?['users','sessions','platform_audit_records']:o.id==='access_context'?['tenant_memberships','role_bindings','role_permissions','guardian_access_grants','entitlement_grants']:o.id==='offered_plans'?['plan_versions','plan_capabilities','price_components']:[];
 const db=t?['DB.'+t.name]:related.map(name=>'DB.'+name),activation=activationRequirements[o.id],owner=['students_list','students_view','students_create','students_edit'].includes(o.id)?studentOwner:o.implementation_prerequisites||null;
 if(owner)o.implementation_prerequisites=owner;
 task('API.'+o.id,`Implement ${o.method.toUpperCase()} ${o.path}`,t?.owner||'shared_adapter',
  ['BASE.rbac','BASE.transactions','BASE.retry',...db,...(owner?['BASE.objects',...owner.tables.map(name=>'DB.'+name)]:[]),...(activation?['BASE.objects',...activation.tables.map(name=>'DB.'+name),...(o.id==='academic_years_activate'?['API.schools_activate']:[])]:[])],
  ['operation:'+o.id,...o.guards],['Request/response schema, status/errors, scope and exact permission implemented',...o.evaluation||['Bounded identity/token/provider proof and safe response'],...(activation?.requirements||[]),...(owner?.requirements||[]),'Observed output and owner side effects match contract; no duplicate alternate implementation']);
}
for(const s of [...ui.screens,...ui.portal_screens,...authRoutes,...ui.shared_routes])task('UI.'+s.id,'Implement '+s.route,'frontend',['BASE.client',...(s.operations||[]).map(id=>'API.'+id)],[s.id,s.route],['Consume only mapped typed API clients or documented provider adapter','Every named guard and loading/empty/error/conflict/revocation state evaluated','No forbidden fields/actions; keyboard/mobile and deep-link/context switch covered']);
for(const g of guards)task('GUARD.'+g.id,'Implement and adversarially evaluate '+g.id,'security',['BASE.rbac'],[g.id],['True predicate authorizes only intended scope; each failed conjunct denies','UI bypass/direct API/job/download/token tests preserve same denial']);
const flows=ui.modules.map(m=>({id:'FLOW.'+m.id,module:m.id,title:m.name,task:'E2E.'+m.id,login_prefix:['L01','L02','L03','L04','L05'],screens:ui.screens.filter(s=>s.module===m.id).map(s=>s.id),operations:catalogue.operations.filter(o=>o.module===m.id).map(o=>o.id),tables:schema.tables.filter(t=>t.feature===m.id).map(t=>t.name),decision_gates:m.decisions,acceptance_case:'A'+m.id.slice(1),negative_cases:['wrong role','wrong tenant','wrong school/entity','revoked relation','invalid type/state','stale version','duplicate key','disabled/runoff capability','provider/worker failure as applicable'],completion:['owner state correct','financial/capacity/history consistent','audit/outbox/job evidence retained','only authorized UI/portal projection','logout denies replay'],evidence:[],status:'planned'}));
const featureSteps={
 F01:['platform_onboard','memberships','access_context','schools_create','campuses_create','accounting_entities_create','campus_accounting_assignments_create','academic_years_create','academic_years_activate','schools_activate'],
 F02:['invitations_create','invitations_accept','role_bindings_create','access_context','role_bindings_revoke'],
 F03:['students_create','guardians_create','guardian_links_create','guardian_links_verify','guardian_links_activate','guardian_access_grants_grant','enrolments_create','enrolments_approve','enrolments_apply','portal_children','enrolments_transfer'],
 F04:['academic_years_create','terms_create','sections_create','teaching_assignments_create','curriculum_versions_create','curriculum_versions_review','curriculum_versions_approve','timetable_versions_create','timetable_versions_validate','timetable_versions_approve','timetable_versions_publish'],
 F05:['staff_profiles_create','staff_profiles_bind-user','employment_periods_create','employment_periods_approve','teaching_assignments_create','leave_requests_create','leave_requests_submit','leave_requests_approve','employment_periods_end','handover_tasks_acknowledge'],
 F06:['attendance_sessions_generate','attendance_sessions_mark','attendance_sessions_submit','attendance_sessions_lock','portal_attendance','attendance_sessions_correct'],
 F07:['payer_accounts_create','fee_schedule_versions_create','fee_schedule_versions_submit','fee_schedule_versions_approve','fee_schedule_versions_activate','charge_batches_create','charge_batches_preview','charge_batches_approve','charge_batches_post','concessions_create','concessions_submit','concessions_approve','concessions_apply','portal_balances'],
 F08:['payment_intents_create','payment_intents_submit','payments_webhook','payment_transactions_view','payment_transactions_allocate','receipts_view','portal_receipts','refund_cases_create','refund_cases_approve','refund_cases_send','refund_cases_lookup','settlements_match','settlements_reconcile'],
 F09:['grading_schemes_create','grading_schemes_approve','assessment_definitions_create','assessment_definitions_approve','assessment_definitions_open','assessment_attempts_create','assessment_attempts_enter-marks','assessment_attempts_submit','assessment_attempts_moderate','assessment_attempts_approve','result_publications_publish','portal_results','result_publications_correct'],
 F10:['document_templates_create','document_template_versions_create','document_template_versions_preview','document_template_versions_approve','document_issuance_requests_issue','job_status','portal_documents','portal_document_download','issued_documents_void'],
 F11:['notices_create','notices_preview','notices_approve','notices_schedule','messaging_webhook','portal_notices','portal_acknowledge','notices_cancel'],
 F12:['public_enquiry','applications_create','applications_submit','applications_review','offers_create','offers_approve','offers_issue','applicant_view','applicant_accept','offers_handoff'],
 F13:['portal_case_create','parent_cases_triage','parent_cases_assign','parent_cases_respond','parent_cases_resolve','portal_cases','parent_cases_close','parent_cases_reopen'],
 F14:['learning_resources_create','learning_assignments_create','learning_assignments_publish','portal_learning','object_upload','object_complete','portal_submission','submissions_review','submissions_release'],
 F15:['media_assets_upload','media_assets_scan','media_assets_approve','publication_consents_create','publication_consents_verify','public_media_versions_publish','website_pages_create','website_page_versions_approve','website_page_versions_publish','website_deployments_deploy','public_page','publication_consents_revoke','public_media_versions_revoke'],
 F16:['suppliers_create','suppliers_verify','suppliers_approve','purchase_requisitions_create','purchase_requisitions_submit','purchase_requisitions_approve','purchase_orders_create','purchase_orders_approve','purchase_orders_issue','goods_receipts_create','goods_receipts_accept','supplier_invoices_match','supplier_invoices_approve','store_orders_reserve','store_orders_confirm','store_orders_fulfil','stock_returns_receive','stock_returns_restock'],
 F17:['library_titles_create','library_copies_create','library_holds_create','library_holds_reserve','library_loans_create','library_loans_checkout','library_loans_renew','library_loans_return','library_fine_requests_approve','library_fine_requests_handoff'],
 F18:['vehicles_create','routes_create','route_versions_create','route_versions_approve','route_versions_activate','transport_assignments_create','transport_assignments_approve','trips_create','trips_dispatch','trips_board','trips_alight','trips_handover','trips_close'],
 F19:['bed_allocations_create','bed_allocations_approve','bed_allocations_check-in','boarding_rollcalls_create','boarding_rollcalls_record','boarding_rollcalls_submit','boarding_leave_requests_create','boarding_leave_requests_approve','boarding_leave_requests_depart','boarding_leave_requests_return','meal_menus_approve','meal_orders_approve','meal_orders_fulfil','bed_allocations_check-out'],
 F20:['health_instructions_create','health_instructions_verify','health_instructions_approve','health_instructions_acknowledge','health_incidents_create','health_incidents_triage','health_incidents_care','health_incidents_escalate','emergency_access_grants_grant','emergency_access_grants_review','health_incidents_close'],
 F21:['pay_term_versions_create','pay_term_versions_approve','payroll_runs_create','payroll_runs_validate','payroll_runs_approve','payroll_runs_disburse','payroll_disbursements_lookup','payroll_runs_reconcile','payroll_runs_close','journals_create','journals_validate','journals_approve','journals_post','accounting_periods_close','journals_reverse'],
 F22:['metric_definitions_create','report_jobs_run','job_status','report_jobs_download'],
 F23:['integration_connections_create','integration_connections_test','integration_connections_approve','integration_connections_activate','sync_runs_dry-run','sync_runs_reconcile','sync_runs_apply','sync_quarantines_review','sync_quarantines_resolve','integration_connections_rotate','integration_connections_disable'],
 F24:['offered_plans','subscription_contracts_create','subscription_contracts_quote','subscription_contracts_accept','platform_invoices_preview','platform_invoices_issue','platform_payments_lookup','platform_payments_reconcile','subscription_contracts_restrict','runoff_grants_approve','subscription_contracts_reactivate','subscription_contracts_cancel','subscription_contracts_close']
};
for(const f of flows){f.ordered_steps=featureSteps[f.module].map((id,n)=>{if(!operationBy.has(id))throw Error('Feature journey missing operation '+id);const o=operationBy.get(id),p=catalogue.permissions.find(p=>p.key===o.permission);return{step:n+1,operation_id:id,task:'API.'+id,guards:o.guards,eligible_actor_roles:p.roles,principal_types:p.principal_types||['authenticated_human'],actor_handover:id==='platform_onboard'?'Operator verifies ownership; owner subsequently logs in as themselves; no impersonation':o.approval?'Independently authorized approver reviews exact content version':'Current authorized actor for this step; role/relation rechecked',precondition:'Relevant source records and approved workflow versions prepared; stage/provider/policy gates hold',assertion:'Verify owner side effect and authorized UI projection against '+f.acceptance_case};});f.operations=[...new Set([...f.operations,...f.ordered_steps.map(s=>s.operation_id)])];f.shared_consumers=[...new Set(f.operations.flatMap(id=>operationBy.get(id).consumers).filter(c=>c.kind!=='verified_provider_ingress').map(c=>c.id))];f.failure_exits=['Safe denial/validation with no partial owner effect','Conflict retains safe draft and revalidates current version','Unknown provider outcome enters reconciliation','Approved correction/supersession retains original history'];}
for(const f of flows)task(f.task,'Evaluate login → '+f.title+' → correction/failure → logout','feature reviewer',['BASE.release',...f.tables.map(name=>'DB.'+name),...f.shared_consumers.map(id=>'UI.'+id),...f.operations.map(id=>'API.'+id),...f.decision_gates.map(id=>'DEC.'+id)],[f.id,f.acceptance_case],f.completion.concat(f.negative_cases),'end_to_end');
const loginSteps=[
 ['L01','Anonymous entry','/login',[],'No private data; intended return route allowlisted'],
 ['L02','Provider callback','/auth/callback',[],'Code/state/nonce/issuer/audience/PKCE validation; account linking never by email alone'],
 ['L03','Resolve actor','/session',['me','memberships'],'Verified identity only; missing/suspended membership cannot unlock tenant'],
 ['L04','Select context','/select-tenant',['memberships','me'],'Staff/family select a current tenant; verified operator may choose platform without school membership and perform verified platform_onboard; zero membership/no operator leads to safe contact, never automatic owner'],
 ['L05','Load authorized workspace','/tenants/:tenantId/select-school',['access_context'],'Exact role/relation/field/capability gates; no automatic owner clinical/salary grants'],
 ['L06','Perform feature command','feature route',['mapped feature operations'],'Version/key/type/approval checks; owner atomic effect or explicit asynchronous state'],
 ['L07','Observe completion','/tenants/:tenantId/tasks/:jobId',['job_status'],'Current permission and owner effect; accepted/provider unknown never shown as final success'],
 ['L08','Revoke or switch context','current route',['me','memberships'],'Cancel stale requests; clear old cache/drafts; direct and background requests reauthorize'],
 ['L09','Logout/replay','/logout',['session_logout'],'Session/provider logout contract; private cache cleared; old protected request denied and revoked local/provider session cannot be auto-created by /me']
].map(([id,name,route,operations,expected])=>({id,name,route,operations,expected,task:'BASE.identity',status:'planned',evidence:[]}));
save('end-to-end-flows.json',{login_steps:loginSteps,features:flows});
const previousTasks=fs.existsSync(path.join(root,'implementation-tasks.json'))?read('implementation-tasks.json'):{tasks:[],retired_tasks:[]};
const previousBy=new Map(previousTasks.tasks.map(t=>[t.id,t]));
function schemaClosure(start){const found=new Map();function walk(v){if(!v||typeof v!=='object')return;if(v.$ref?.startsWith('#/components/schemas/')){const n=v.$ref.split('/').pop();if(!found.has(n)){const model=api.components.schemas[n];found.set(n,model);walk(model)}}for(const child of Object.values(v))walk(child)}walk(start);return Object.fromEntries([...found].sort(([a],[b])=>a.localeCompare(b)));}
for(const t of tasks){
 const op=t.id.startsWith('API.')?operationBy.get(t.id.slice(4)):null;
 const http=op?api.paths[op.path][op.method]:null;
 const targetSpec=t.id.startsWith('DB.')?tableBy.get(t.id.slice(3)):op?{operation:op,http,models:schemaClosure(http),rbac:catalogue.permissions.find(p=>p.key===op.permission),guards:guards.filter(g=>op.guards.includes(g.id))}:t.id.startsWith('UI.')?routes.find(r=>r.id===t.id.slice(3)):t.id.startsWith('E2E.')?flows.find(f=>f.task===t.id):t.id.startsWith('GUARD.')?guards.find(g=>t.id==='GUARD.'+g.id):t.id==='BASE.identity'?{acceptance:t.acceptance,browser_auth:read('auth-web.json')}:t.id==='BASE.rbac'?{acceptance:t.acceptance,runtime:read('access-runtime.json')}:t.acceptance;
 t.managed_by='contracts_builder';t.spec_hash=crypto.createHash('sha256').update(JSON.stringify({title:t.title,depends_on:t.depends_on,targets:t.targets,acceptance:t.acceptance,targetSpec})).digest('hex');
 const old=previousBy.get(t.id);if(old){for(const k of ['assigned_to','status','evidence','completed_at','reviewed_by','previous_status','change_reason'])if(old[k]!==undefined)t[k]=old[k];
  if(old.spec_hash&&old.spec_hash!==t.spec_hash&&old.status!=='planned'){t.previous_status=old.status;t.status='needs_review';t.change_reason='Contract/dependency changed; prior evidence retained but requires review';t.completed_at=null;}
 }
}
let changed=true;while(changed){changed=false;for(const t of tasks)if(t.status==='done'&&t.depends_on.some(id=>tasks.find(d=>d.id===id)?.status!=='done')){t.previous_status='done';t.status='needs_review';t.change_reason='Dependency is no longer complete; evidence retained';t.completed_at=null;changed=true;}}
for(const old of previousTasks.tasks.filter(t=>!tasks.some(n=>n.id===t.id)&&t.managed_by!=='contracts_builder'))tasks.push(old);
const retired=[...(previousTasks.retired_tasks||[]),...previousTasks.tasks.filter(t=>t.managed_by==='contracts_builder'&&!tasks.some(n=>n.id===t.id))];
save('implementation-tasks.json',{version:1,status:tasks.some(t=>t.status!=='planned')?'implementation_in_progress':'planned_not_implemented',scope:'all 24 target modules',source_contracts:['implementation-schema.json','openapi.json','operations.json','modules-ui.json','route-guards.json'],tasks,retired_tasks:retired,completion_rule:'No done status without reviewed runtime evidence and completed dependencies; specifications passing is not implementation completion'});
const existingEvidence=fs.existsSync(path.join(root,'evidence-register.json'))?read('evidence-register.json'):{records:[]};
save('evidence-register.json',{version:1,records:existingEvidence.records,record_schema:{task_id:'existing task ID',task_spec_hash:'current target task spec_hash',contract_hashes:'map filename -> SHA-256',build_id:'immutable tested build',environment:'isolated fixture/staging/provider sandbox',scenario_ids:'nonempty array',expected:'explicit records/versions/response/UI',actual:'observed records/versions/response/UI',artifact_links:'nonempty array',coverage:'column_ids/relation_ids/logical_reference_ids or api_cases/guards/operation_ids as appropriate',result:'pass|fail|blocked',reviewed_by:'named independent reviewer',reviewed_at:'UTC timestamp'},completion_rule:'A task remains planned/in_progress until reviewed passing evidence and dependencies are complete; failed/blocked evidence is retained'});
const taskById=new Map(tasks.map(t=>[t.id,t]));
for(const c of [...columnCards,...logicalReferences]){c.status=taskById.get(c.task).status;c.evidence=taskById.get(c.task).evidence;}
for(const r of relations){r.status=taskById.get(r.source_task).status;r.evidence=taskById.get(r.source_task).evidence;}
for(const f of flows){f.status=taskById.get(f.task).status;f.evidence=taskById.get(f.task).evidence;}
for(const step of loginSteps){step.status=taskById.get(step.task).status;step.evidence=taskById.get(step.task).evidence;}
save('schema-review-inventory.json',{tables:schema.tables.map(t=>({name:t.name,scope:t.scope,owner:t.owner,feature:t.feature,task:'DB.'+t.name,primary_key:t.primary_key,unique:t.unique_rules,columns:t.columns.map(c=>t.name+'.'+c.name),relations:relations.filter(r=>r.source_table===t.name).map(r=>r.id),writer:trace.tables.find(x=>x.table===t.name)})),columns:columnCards,relations,logical_references:logicalReferences});
save('end-to-end-flows.json',{login_steps:loginSteps,features:flows});
console.log(`Delivery plan: ${tasks.length} tasks, ${columnCards.length} column cards, ${relations.length} relation cards, ${routes.length} route/component contracts and ${flows.length} feature journeys.`);
