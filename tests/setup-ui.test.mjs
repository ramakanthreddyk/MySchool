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
 assert.equal(setupAllowed({...context,auth_level:'basic',bindings:[{...context.bindings[0],scope_kind:'organisation'}]},'schools','edit',{school_id:'A'}),false);
 assert.equal(setupAllowed({...context,auth_level:'mfa',bindings:[{...context.bindings[0],scope_kind:'organisation'}]},'schools','edit',{school_id:'A'}),true);
});
