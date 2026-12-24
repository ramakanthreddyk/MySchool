import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,tenantA} from './helpers/auth-fixture.mjs';
import {seedStudents} from './helpers/student-fixture.mjs';
import {setupBinding,schoolRoleIdentity} from './helpers/setup-fixture.mjs';

/** Exercise the public batch contract with a restricted runtime and a single user authorised for two schools. */
test('Batch receipts isolate schools and validate immutable import metadata',async()=>{
 const f=await fixture({strongAcrValues:['fixture-strong']});
 try{
  const seed=await seedStudents(f),[north,south]=seed.schools[tenantA];
  await setupBinding(f,{keys:['students.list','students.view','students.create','students.view.personal'],kind:'school',school:south,template:'registrar'});
  await schoolRoleIdentity(f,'second-importer',{template:'registrar',keys:['students.list','students.view','students.create','students.view.personal'],school:north});
  const other=await f.login({overrides:{sub:'second-importer',acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}});
  const auth=await f.login({overrides:{acr:'fixture-strong',auth_time:Math.floor(Date.now()/1000)}});
  /** Send ordinary authenticated HTTP requests without direct owner writes. */
  async function request(school,body=null,path='',cookie=auth.session){
   const response=await fetch(f.base+'/api/v1/tenants/'+tenantA+'/schools/'+school+'/enrolment-batches'+path,{method:body?'POST':'GET',
    headers:{cookie,origin:f.settings.webOrigin,'content-type':'application/json','x-requested-with':'MySchool'},body:body?JSON.stringify(body):undefined});
   return {status:response.status,data:await response.json()};
  }
  const plan={id:crypto.randomUUID(),kind:'import',file_hash:'a'.repeat(64),items:[{line:2}]};
  const created=await request(north,plan);
  assert.equal(created.status,201,JSON.stringify(created.data));
  assert.equal((await request(north,plan)).status,201);
  assert.equal((await request(north,{...plan,items:[{line:3}]})).status,409);
  assert.equal((await request(north,{...plan,items:[{line:2,name:'Excluded'}]})).status,422);
  const submission={id:plan.id,reason:'Reviewed placements',items:[{index:0,id:crypto.randomUUID(),version:1}]};
  for(const [school,cookie] of [[north,auth.session],[south,auth.session],[north,other.session]]){
   assert.equal((await request(school,submission,'/submit',cookie)).status,404);
  }
  assert.equal((await request(north,{...submission,reason:''},'/submit')).status,422);
  const list=await request(north);
  assert.equal(list.status,200,JSON.stringify(list.data));
  assert.equal(list.data.items.length,1);assert.equal(list.data.items[0].plan,null);
  assert.equal((await request(south)).data.items.length,0);
  assert.equal((await request(south,null,'/'+plan.id)).status,404);
  const detail=await request(north,null,'/'+plan.id);
  assert.deepEqual(detail.data.items[0].plan,plan);
  assert.deepEqual(detail.data.items[0].receipts,[{student:null,enrolment:null}]);
  assert.equal((await request(north,null,'/'+plan.id,other.session)).status,404);
  assert.equal((await request(north,null,'',other.session)).data.items.length,0);
  const items=Array.from({length:1000},(_,i)=>({line:i+2}));
  for(let i=0;i<10;i++)assert.equal((await request(north,{...plan,items,id:crypto.randomUUID()})).status,201);
  const page=await request(north);
  assert.equal(page.data.total,11);assert.ok(page.data.items.every(row=>row.total===1000&&row.completed===0&&row.receipts===null));
  assert.equal(page.data.items.length,10);assert.equal(page.data.more,true);
  const last=await request(north,null,'?offset=10');
  assert.equal(last.data.items.length,1);assert.equal(last.data.items[0].id,plan.id);assert.equal(last.data.more,false);
  const filtered=await request(north,null,'?kind=import&limit=25');
  assert.equal(filtered.data.items.length,11);assert.equal(filtered.data.more,false);
  assert.equal((await request(north,null,'?kind=apply')).data.total,0);
  for(const path of ['?limit=100','?offset=-1','?kind=unknown','?limit=10&limit=50','?search=1']){
   assert.equal((await request(north,null,path)).status,422);
  }
  await f.admin(db=>db.query("INSERT INTO app.students(tenant_id,school_id,local_reference,legal_name,status) VALUES ($1,$2,'N1','North private','prospect'),($1,$3,'S1','South private','prospect')",[tenantA,north,south]));
  const refs={references:['N1','S1','unused']};
  assert.deepEqual((await request(north,refs,'/check')).data,{remaining:998,existing:['N1']});
  assert.deepEqual((await request(south,refs,'/check')).data,{remaining:998,existing:['S1']});
  assert.equal((await request(north,{references:Array(1001).fill('1')},'/check')).status,422);
  assert.equal((await request(north,{references:['a'],extra:1},'/check')).status,422);
  const full=await request(north,{...plan,items,id:crypto.randomUUID()});
  assert.equal(full.status,409);assert.equal(full.data.code,'CAPACITY_EXCEEDED');
  assert.equal((await request(north,{...plan,items,id:page.data.items[0].id})).status,201);
 }finally{await f.close();}
});
