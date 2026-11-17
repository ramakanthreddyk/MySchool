module.exports=function({schema,api,catalogue,fieldPolicy,ui}){
 const owned=schema.tables.find(t=>t.name==='object_uploads');
 owned.implementation_constraints.push({id:'object_uploads.exact_source',kind:'owner_deferred_constraint',expression:'Immutable exact guardian-link/object/uploader/command/source-version/current-authority digest and bounded finite expiry; one immutable finalized object version; complete attributed upload command and restricted object checked at commit',contract:'43_Restricted_Evidence_Transport.md'});
 for(const c of owned.columns)if(!['id','tenant_id','version','created_at','updated_at'].includes(c.name)){
  c.classification='system_only';const field=fieldPolicy.tables.find(t=>t.table===owned.name).fields.find(f=>f.name===c.name);field.classification='system_only';field.read_permission=null;field.export='Never generic export; source authorization only';
  for(const suffix of ['Read','Create','Update','ChildInput']){const m=api.components.schemas[owned.name+suffix];if(m?.properties){delete m.properties[c.name];if(m.required)m.required=m.required.filter(k=>k!==c.name);}}
 }
 // All source-proof fields above are private, so their old generic field key
 // has no consumer. Remove the orphan declaration rather than invent a role.
 const orphan='object_uploads.view.restricted';
 if(catalogue.operations.some(o=>o.permission===orphan)||fieldPolicy.tables.some(t=>t.fields.some(f=>f.read_permission===orphan)))throw Error('Upload proof field needs an explicit owner contract');
 catalogue.permissions=catalogue.permissions.filter(p=>p.key!==orphan);
 const owner={tables:['objects','object_uploads','object_scan_results','object_access_links','guardian_links','guardians','students','schools','tenant_memberships','service_principals','policy_versions','policy_bindings','workflow_instances','command_requests','audit_records','outbox_events'],requirements:[
  'Restricted pending guardian-link evidence only: current same-binding source verify/view/personal and both parents; safeguarding reviewer, approved D11 required actual MFA/strong auth and current source-scope capability; no proof/status/account/grant assignment',
  'A separately provisioned non-owner NOINHERIT evidence credential has one current tenant worker principal with exact object permission, guardian verify capability and actual source school/organisation scope; ordinary web/activation worker grants remain unchanged',
  'Closed approved registry.guardian_evidence/D11 guardian_evidence_v1 pins scanner engine/minimum signature database and bounds content types, bytes, retained per-link count, lifetime, auth level and retention; stable source/policy/principal versions rechecked before and after external work',
  'Exact source FK and uploader/command association; checksum/byte count/type signatures, encrypted versioned private storage, fixed upload key/token identity, cookie Origin/custom header guards, bounded expiring hash-only URL tokens and current redemption authorization',
  'Completion is synchronous bounded read-only scanning with durable quarantined start and command/object version fence; process interruption or lost authority leaves quarantine, explicit clean scan only; resumable exact-key claim and strict minimal receipt',
  'Current clean status/latest scan and source authority required at URL issue and redemption; late revocation/source drift denies bytes, authorized access audited without domain events; no raw storage metadata/IDs on routine staff pages'
 ]};
 const ids=['object_upload','object_complete','object_download','object_content_put','object_content_get'];
 for(const id of ids){const op=catalogue.operations.find(o=>o.id===id),http=api.paths[op.path][op.method];op.implementation_prerequisites=owner;op.rbac_relations=owner.requirements[0];http.security=[{browserSession:[]}];http['x-implementation-stage']='Restricted pending guardian-link evidence transport; verification/account/grant/portal owners remain separate';
  if(op.method!=='get')for(const h of ['Origin','X-Requested-With'])if(!http.parameters.some(p=>p.name===h))http.parameters.push({name:h,in:'header',required:true,schema:h==='Origin'?{type:'string'}:{type:'string',const:'MySchool'}});
  if(id==='object_upload'&&!http.parameters.some(p=>p.name==='If-Match'))http.parameters.push({name:'If-Match',in:'header',required:true,schema:{type:'string',pattern:'^"[1-9][0-9]*"$'},description:'Exact current source guardian-link version'});
  if(id.startsWith('object_content_')){
   http.parameters.push({name:'token',in:'query',required:true,schema:{type:'string',pattern:'^[A-Za-z0-9_-]{43}$'}},{name:'X-Requested-With',in:'header',required:true,schema:{type:'string',const:'MySchool'}});http.parameters=http.parameters.filter((p,i,a)=>a.findIndex(q=>q.name===p.name&&q.in===p.in)===i);
   const binary=Object.fromEntries(['application/pdf','image/png','image/jpeg'].map(type=>[type,{schema:{$ref:'#/components/schemas/ObjectBytes'}}]));
   if(op.method==='put'){op.response=null;http.requestBody={required:true,content:binary};delete http.responses['200'];http.responses['204']={description:'Exact immutable bytes finalized, or same fixed upload confirmed',headers:{ETag:{schema:{type:'string'},description:'Stable finalized object version for completion'}}};http.parameters.find(p=>p.name==='If-Match').description='Original reserved object version 1; replay uses the same reservation Idempotency-Key and token';}
   else http.responses['200']={description:'Authorized current clean attachment; no-store/nosniff, fixed safe filename',content:binary};
  }
 }
 const complete=catalogue.operations.find(o=>o.id==='object_complete');complete.response='ObjectCompletion';complete.async=false;api.paths[complete.path].post.responses['200'].content['application/json'].schema={$ref:'#/components/schemas/ObjectCompletion'};
 api.paths[complete.path].post.requestBody.content['application/json'].schema={type:'object',additionalProperties:false,required:['reason'],properties:{reason:{type:'string',minLength:1,maxLength:1000}}};
 complete.request='ObjectCompleteInput';api.components.schemas.ObjectCompleteInput=api.paths[complete.path].post.requestBody.content['application/json'].schema;api.paths[complete.path].post.requestBody.content['application/json'].schema={$ref:'#/components/schemas/ObjectCompleteInput'};
 api.components.schemas.Error.properties.code.enum.push('SOURCE_CHANGED','EVIDENCE_NOT_CLEAN');
 const screen=ui.screens.find(s=>s.id==='F03.guardian_links');screen.roles=screen.roles.filter(r=>r!=='authenticated_user');for(const id of ids)if(!screen.operations.includes(id))screen.operations.push(id);
};
