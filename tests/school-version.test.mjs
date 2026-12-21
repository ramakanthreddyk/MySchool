import test from 'node:test';
import assert from 'node:assert/strict';
import {schoolClient} from '../frontend/api/school-client.js';

test('School commands use a corroborated record version after proxy compression',async()=>{
 for(const [tag,expected] of [['W/"2"','"2"'],['W/"3"','W/"3"'],['"2"','"2"'],[null,null]]){
  const client=schoolClient({routes:{schools_view:{path:'/schools/{id}'}},request:async()=>({data:{version:2},response:{headers:{get:()=>tag}}})});
  assert.equal((await client.setupView('tenant','schools','id')).etag,expected);
 }
});
