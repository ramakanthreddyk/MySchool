import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fixture,tenantA,tenantB} from './helpers/auth-fixture.mjs';
import {authorize,ceiling} from '../backend/access/policy.mjs';
const manifest=(keys,kind,extras=[])=>({schema_version:1,kind:'manifest',entries:[...keys.map(text=>({key:'permission',value_type:'text',text})),{key:'scope_kind',value_type:'text',text:kind},...extras]});
const moduleFor={schools:'F01',accounting_entities:'F01',refund_cases:'F08',pay_term_versions:'F21'};
const binding=(id,kind,keys,extra={})=>({id,kind,tenant_id:tenantA,school_id:null,campus_id:null,entity_id:null,template_key:'school_admin',ceiling:manifest(keys,kind),effects:Object.fromEntries(keys.map(k=>[k,'allow'])),module_keys:[...new Set(keys.map(k=>moduleFor[k.split('.')[0]]||'shared'))],...extra});
const request=(permission,resource,extra={})=>({permission,resource,relationship:true,policy:true,workflow:true,operationReady:true,...extra});
test('RBAC never composes permission/scope/fields across bindings; denial and ceilings are hard boundaries',()=>{
 const read=binding('read','organisation',['schools.view']),write=binding('write','school',['schools.edit'],{school_id:'school-a'});
 assert.equal(authorize([read,write],request('schools.edit',{tenant_id:tenantA,school_id:'school-b'})),false);
 assert.equal(authorize([read,write],request('schools.edit',{tenant_id:tenantA,school_id:'school-a'})),true);
 assert.equal(authorize([read],request('schools.view',{tenant_id:tenantB,school_id:'school-a'})),false);
 const deny=binding('deny','school',['schools.view'],{school_id:'school-a',effects:{'schools.view':'deny'}});
 assert.equal(authorize([read,deny],request('schools.view',{tenant_id:tenantA,school_id:'school-a'})),false);
 assert.equal(authorize([read,deny],request('schools.view',{tenant_id:tenantA,school_id:'school-b'})),true);
 assert.equal(authorize([read],request('schools.view',{tenant_id:tenantA},{relationship:false})),false);
 assert.equal(authorize([read],request('schools.view',{tenant_id:tenantA},{capability:'tenancy.schools.view'})),false);
 assert.equal(authorize([read],request('schools.view',{tenant_id:tenantA},{requiredAuth:'strong'})),false);
 assert.equal(authorize([{...read,ceiling:{...read.ceiling,untrusted:true}}],request('schools.view',{tenant_id:tenantA})),false);
 const entity=binding('finance','entity',['refund_cases.send'],{entity_id:'entity-a',template_key:'finance_approver',ceiling:manifest(['refund_cases.send'],'entity',[{key:'max_amount',value_type:'decimal',decimal:'100.00'},{key:'currency',value_type:'text',text:'USD'}])});
 assert.equal(authorize([entity],request('refund_cases.send',{tenant_id:tenantA,entity_id:'entity-a'},{amount:'100.00',currency:'USD'})),true);
 assert.equal(authorize([entity],request('refund_cases.send',{tenant_id:tenantA,entity_id:'entity-a'},{amount:'100.00000001',currency:'USD'})),false);
 assert.equal(authorize([entity],request('refund_cases.send',{tenant_id:tenantA,entity_id:'entity-a'},{amount:'1',currency:'EUR'})),false);
 assert.equal(authorize([entity],request('refund_cases.send',{tenant_id:tenantA,entity_id:'entity-b'},{amount:'1',currency:'USD'})),false);
 const payrollView=binding('pay','school',['pay_term_versions.view'],{school_id:'school-a',template_key:'payroll_preparer'}),salary=binding('field','organisation',['pay_term_versions.view.salary'],{template_key:'payroll_preparer'});
 assert.equal(authorize([payrollView,salary],request('pay_term_versions.view',{tenant_id:tenantA,school_id:'school-a'},{fieldPermission:'pay_term_versions.view.salary'})),false);
 assert.equal(ceiling({...read,kind:'route'}),null);
});
export async function grantFixture(f,{kind,schoolId=null,entityId=null,keys,effect='allow',scopeId=null}){
 return f.admin(async db=>{
  await db.query("INSERT INTO app.tenant_access_profiles(tenant_id,profile_key,assigned_by_user_id,command_hash,request_hash) VALUES ($1,'complete',$2,$3,$4) ON CONFLICT (tenant_id) DO UPDATE SET profile_key='complete'",[tenantA,f.user,crypto.randomBytes(32),crypto.randomBytes(32)]);
  const scope=scopeId||(await db.query('INSERT INTO app.scope_bindings(tenant_id,kind,school_id,entity_id) VALUES ($1,$2,$3,$4) RETURNING id',[tenantA,kind,schoolId,entityId])).rows[0].id;
  const role=(await db.query("INSERT INTO app.roles(tenant_id,name,template_key,status,permission_ceiling) VALUES ($1,$2,'school_admin','active',$3) RETURNING id",[tenantA,crypto.randomUUID(),manifest(keys,kind)])).rows[0].id;
  for(const key of keys)await db.query('INSERT INTO app.role_permissions(tenant_id,role_id,permission_id,effect) SELECT $1,$2,id,$3 FROM app.permissions WHERE key=$4',[tenantA,role,effect,key]);
  return(await db.query('INSERT INTO app.role_bindings(tenant_id,membership_id,role_id,scope_id,effective_from,granted_by_user_id) VALUES ($1,$2,$3,$4,now()-interval \'1 day\',$5) RETURNING id',[tenantA,f.member,role,scope,f.user])).rows[0].id;
 });
}
test('Access context exposes only assigned school/entity labels; SQL rejects incompatible or deferred scopes',async()=>{
 const f=await fixture();try{
  const [a,b]=await f.admin(async db=>{const schools=[];for(const code of ['A','B'])schools.push((await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,$2,$3,'active','en','UTC') RETURNING id",[tenantA,'School '+code,code])).rows[0].id);return schools;});
  const entity=await f.admin(async db=>(await db.query("INSERT INTO app.accounting_entities(tenant_id,name,currency,country_code,status) VALUES ($1,'Entity A','USD','US','active') RETURNING id",[tenantA])).rows[0].id);
  const assignment=await grantFixture(f,{kind:'school',schoolId:a,keys:['schools.view']});
  const {session}=await f.login();const url=f.base+'/api/v1/tenants/'+tenantA+'/access-context';
  let context=await(await fetch(url,{headers:{Cookie:session}})).json();assert.deepEqual(context.schools.map(s=>s.id),[a]);assert.deepEqual(context.entities,[]);assert.deepEqual(context.capability_keys,[]);assert.equal(context.bindings[0].school_id,a);
  await grantFixture(f,{kind:'entity',entityId:entity,keys:['accounting_entities.view']});context=await(await fetch(url,{headers:{Cookie:session}})).json();assert.deepEqual(context.entities.map(e=>e.id),[entity]);assert.deepEqual(context.schools.map(s=>s.id),[a]);
  await f.admin(db=>db.query('UPDATE app.role_bindings SET revoked_at=now() WHERE id=$1',[assignment]));context=await(await fetch(url,{headers:{Cookie:session}})).json();assert.deepEqual(context.schools,[]);
  await f.admin(async db=>{
   await assert.rejects(db.query("INSERT INTO app.roles(tenant_id,name,status,permission_ceiling) VALUES ($1,'Malformed','active','{}')",[tenantA]),e=>e.code==='23514');
   await assert.rejects(db.query("INSERT INTO app.scope_bindings(tenant_id,kind,school_id) VALUES ($1,'organisation',$2)",[tenantA,a]),e=>e.code==='23514');
   await assert.rejects(db.query("INSERT INTO app.scope_bindings(tenant_id,kind,route_id) VALUES ($1,'route',$2)",[tenantA,crypto.randomUUID()]),e=>e.code==='23514');
   const campus=(await db.query("INSERT INTO app.campuses(tenant_id,school_id,name,code,address,timezone,status) VALUES ($1,$2,'Campus','C','Fixture','UTC','active') RETURNING id",[tenantA,a])).rows[0].id;
   await assert.rejects(db.query("INSERT INTO app.scope_bindings(tenant_id,kind,school_id,campus_id) VALUES ($1,'campus',$2,$3)",[tenantA,b,campus]),e=>e.code==='23514');
   await db.query("INSERT INTO app.scope_bindings(tenant_id,kind,school_id,campus_id) VALUES ($1,'campus',$2,$3)",[tenantA,a,campus]);
  });
  await grantFixture(f,{kind:'organisation',keys:['schools.view']});await grantFixture(f,{kind:'school',schoolId:b,keys:['schools.view'],effect:'deny'});
  context=await(await fetch(url,{headers:{Cookie:session}})).json();assert.deepEqual(context.schools.map(s=>s.id),[a]);assert.equal(context.scope_denials[0].school_id,b);
 }finally{await f.close();}
});
test('Capability projection cannot widen a school-specific item or revive an inactive contract',async()=>{
 const f=await fixture();try{
  const ids=await f.admin(async db=>{
   const school=(await db.query("INSERT INTO app.schools(tenant_id,name,code,status,primary_language,calendar_timezone) VALUES ($1,'Assigned school','CAP','active','en','UTC') RETURNING id",[tenantA])).rows[0].id;
   const account=(await db.query("INSERT INTO app.platform_billing_accounts(tenant_id,legal_name,contact_email,currency,status) VALUES ($1,'Fixture','fixture@example.test','USD','active') RETURNING id",[tenantA])).rows[0].id;
   const contract=(await db.query("INSERT INTO app.subscription_contracts(billing_account_id,tenant_id,starts_on,timezone,terms_version,status,renewal_rule,accepted_by_user_id,accepted_at) VALUES ($1,$2,current_date-1,'UTC','fixture-v1','active','manual',$3,now()) RETURNING id",[account,tenantA,f.user])).rows[0].id;
   const plan=(await db.query("INSERT INTO app.plan_versions(key,sequence,name,status,effective_from,terms_version) VALUES ('fixture-plan',1,'Fixture','offered',current_date-1,'fixture-v1') RETURNING id")).rows[0].id;
   const item=(await db.query("INSERT INTO app.subscription_items(contract_id,plan_version_id,tenant_id,school_id,effective_from,quantity) VALUES ($1,$2,$3,$4,now()-interval '1 day',1) RETURNING id",[contract,plan,tenantA,school])).rows[0].id;
   const cap=(await db.query("INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES ('tenancy.schools.view','F01','view',false,$1) RETURNING id",[{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
   const grant=(await db.query("INSERT INTO app.entitlement_grants(tenant_id,subscription_item_id,capability_id,effective_from,state,limits,entitlement_version) VALUES ($1,$2,$3,now()-interval '1 day','active',$4,1) RETURNING id",[tenantA,item,cap,{schema_version:1,kind:'manifest',entries:[]}])).rows[0].id;
   return{school,grant,contract};
  });
  await grantFixture(f,{kind:'school',schoolId:ids.school,keys:['schools.view']});const {session}=await f.login(),url=f.base+'/api/v1/tenants/'+tenantA+'/access-context';
  assert.deepEqual((await(await fetch(url,{headers:{Cookie:session}})).json()).capability_keys,[]);
  await f.admin(db=>db.query('UPDATE app.entitlement_grants SET school_id=$1 WHERE id=$2',[ids.school,ids.grant]));
  assert.deepEqual((await(await fetch(url,{headers:{Cookie:session}})).json()).capability_keys,['tenancy.schools.view']);
  await f.admin(db=>db.query("UPDATE app.subscription_contracts SET status='closed' WHERE id=$1",[ids.contract]));
  assert.deepEqual((await(await fetch(url,{headers:{Cookie:session}})).json()).capability_keys,[]);
 }finally{await f.close();}
});
