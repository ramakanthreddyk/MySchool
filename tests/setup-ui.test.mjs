import {listMemory} from '../frontend/ui.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setupAllowed} from '../frontend/setup.js';
import {setupRoute} from '../frontend/setup-routing.js';
import {setupMeta} from '../frontend/setup-meta.js';
test('Generated setup routes share list/detail parsing and reject malformed or unimplemented paths',()=>{
 const tenant='10000000-0000-0000-0000-000000000001',school='20000000-0000-0000-0000-000000000001',id='30000000-0000-0000-0000-000000000001';
 for(const [table,meta] of Object.entries(setupMeta)){
  const path=meta.route.replace(':tenantId',tenant).replace(':schoolId',school);
  assert.deepEqual(setupRoute(path),{table,tenantId:tenant,schoolId:meta.route.includes(':schoolId')?school:null,id:null});
  assert.equal(setupRoute(path+'/'+id).id,id);
  assert.equal(setupRoute(path+'/invalid'),null);
  assert.equal(setupRoute(path+'/'+id+'/commands/activate'),null);
 }
 assert.equal(setupRoute('/tenants/------------------------------------/admin/schools'),null);
 assert.equal(setupRoute('/tenants/'+tenant+'/admin/students'),null);
 const registry='/tenants/'+tenant+'/schools/'+school+'/students';assert.equal(setupRoute(registry+'/new').action,'create');assert.equal(setupRoute(registry+'/'+id+'/edit').action,'edit');assert.equal(setupRoute(registry+'/new/edit'),null);
});
test('Setup UI advisory guards match scope/field composition, denial and capability boundaries',()=>{
 const context={scope_denials:[],capability_grants:[{key:'tenancy.schools.edit',school_id:'A',state:'active'},{key:'tenancy.schools.view',school_id:'A',state:'active'}],bindings:[{scope_kind:'school',school_id:'A',permission_keys:['schools.edit','schools.view'],max_amount:null,currency:null}]};
 assert.equal(setupAllowed(context,'schools','edit',{school_id:'A'}),true);
 assert.equal(setupAllowed(context,'schools','edit',{school_id:'B'}),false);
 assert.equal(setupAllowed(context,'schools','create'),false);
 assert.equal(setupAllowed({...context,bindings:[{...context.bindings[0],permission_keys:['schools.edit']},{...context.bindings[0],permission_keys:['schools.view']}]},'schools','edit',{school_id:'A'}),false);
 assert.equal(setupAllowed({...context,scope_denials:[{scope_kind:'school',school_id:'A',permission_keys:['schools.view']}]},'schools','edit',{school_id:'A'}),false);
 assert.equal(setupAllowed({...context,capability_grants:[]},'schools','edit',{school_id:'A'}),false);
 assert.equal(setupAllowed({...context,bindings:[{...context.bindings[0],max_amount:'100'}]},'schools','edit',{school_id:'A'}),false);
 assert.equal(setupAllowed({...context,bindings:[{...context.bindings[0],scope_kind:'campus',campus_id:'C'}]},'schools','edit',{school_id:'A'}),false);
 assert.equal(setupAllowed({...context,auth_level:'basic'},'schools','edit',{school_id:'A'}),true);
 assert.equal(setupAllowed({...context,auth_level:'basic',bindings:[{...context.bindings[0],scope_kind:'organisation'}]},'schools','edit',{school_id:'A'}),true);
 assert.equal(setupAllowed({...context,auth_level:'mfa',bindings:[{...context.bindings[0],scope_kind:'organisation'}]},'schools','edit',{school_id:'A'}),true);
});

test('List controls are isolated by member, school and access on the same history entry',()=>{
 const prior=globalThis.history;
 try{
  globalThis.history={state:{route:'existing'},replaceState(value){this.state=value;}};
  const north=listMemory(['tenant','member','North','read']);
  const defaults={query:'',pageSize:25};
  north.save('students',{query:'test search',pageSize:50});
  assert.deepEqual(north.read('students',defaults),{query:'test search',pageSize:50});
  assert.equal(history.state.route,'existing');
  for(const scope of [['tenant','other','North','read'],['tenant','member','South','read'],['tenant','member','North','restricted'],['other','member','North','read']]){
   assert.deepEqual(listMemory(scope).read('students',defaults),defaults);
  }
  north.save('students',defaults);
  assert.deepEqual(north.read('students',defaults),defaults);
 }finally{if(prior===undefined)delete globalThis.history;else globalThis.history=prior;}
});

test('Setup page numbers preserve the existing resource filters and exclude cursors',async()=>{
 const {setupQuery}=await import('../backend/setup/service.mjs');
 const tenant='10000000-0000-0000-0000-000000000001';
 for(const table of Object.keys(setupMeta).filter(t=>t!=='students')){
  const filter=setupQuery(table,tenant,new URLSearchParams('page=3&limit=10&q=test'));
  assert.equal(filter.offset,20,table);
  assert.equal(filter.q,'test',table);
  for(const query of ['page=0','page=-2','page=1.5','page=1000000','page=1&page=2','page=1&cursor=bad']){
   assert.throws(()=>setupQuery(table,tenant,new URLSearchParams(query)),{code:'VALIDATION_FAILED'});
  }
 }
});

test('Directory label queries accept only a bounded set of distinct IDs',async()=>{
 const {setupQuery}=await import('../backend/setup/service.mjs');
 const tenant='10000000-0000-0000-0000-000000000001';
 const ids=Array.from({length:51},(_,i)=>tenant.slice(0,-2)+String(i).padStart(2,'0'));
 assert.throws(()=>setupQuery('enrolments',tenant,new URLSearchParams({ids:tenant})),{code:'VALIDATION_FAILED'});
 assert.deepEqual(setupQuery('enrolments',tenant,new URLSearchParams({ids:tenant,school_id:tenant})).ids,[tenant]);
 for(const table of ['students','guardians']){
  assert.deepEqual(setupQuery(table,tenant,new URLSearchParams({ids:ids.slice(0,50).join(',')})).ids,ids.slice(0,50));
  for(const value of ['',ids.join(','),'bad',tenant+','+tenant,tenant+'&q=test',tenant+'&page=2',tenant+'&ids='+tenant,ids.slice(0,2).join(',')+'&limit=1']){
   assert.throws(()=>setupQuery(table,tenant,new URLSearchParams('ids='+value)),{code:'VALIDATION_FAILED'});
  }
 }
});
