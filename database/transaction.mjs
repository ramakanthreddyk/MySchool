/** Keep setup inside rollback protection and discard connections whose state is uncertain. */
async function pooledTransaction(pool,work,{tenantId,serializable=false}={}){
 const client=await pool.connect();
 let discard=false;
 try{
  await client.query(serializable?'BEGIN ISOLATION LEVEL SERIALIZABLE':'BEGIN');
  if(tenantId!==undefined)await client.query("SELECT set_config('app.tenant_id',$1,true)",[tenantId]);
  if(serializable){
   await client.query("SET LOCAL statement_timeout='5s'");
   await client.query("SET LOCAL lock_timeout='2s'");
  }
  const result=await work(client);
  await client.query('COMMIT');
  return result;
 }catch(error){
  try{await client.query('ROLLBACK');}
  catch{discard=true;}
  throw error;
 }finally{
  client.release(discard);
 }
}

/** Authentication and owner commands establish their own authority inside the transaction. */
export function transaction(pool,work){
 return pooledTransaction(pool,work);
}

/** Workers resolve their tenant from the locked principal, while evidence supplies it up front. */
export function serializableTransaction(pool,work,tenantId){
 return pooledTransaction(pool,work,{tenantId,serializable:true});
}

/** Scope the connection to a validated tenant for this transaction only. */
export async function tenantTransaction(pool,tenantId,work){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(tenantId))throw Error('Invalid tenant ID');
 return pooledTransaction(pool,work,{tenantId});
}
