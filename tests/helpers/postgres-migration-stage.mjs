import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';

/** Stage pending source SQL inside a caller-owned rollback-only transaction. */
export async function stagePostgresMigrations(client,{minimumInstalled=58}={}){
 const directory=new URL('../../database/migrations/',import.meta.url);
 const names=(await fs.readdir(directory)).filter(name=>/^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort();
 const before=(await client.query('SELECT name,checksum FROM app_meta.migrations ORDER BY name')).rows;
 assert.ok(before.length>=minimumInstalled&&before.length<=names.length,'Installed migration history must be a supported source prefix');
 for(let index=0;index<names.length;index++){
  const name=names[index],sql=await fs.readFile(new URL(name,directory),'utf8'),checksum=crypto.createHash('sha256').update(sql).digest('hex');
  if(index<before.length){assert.equal(before[index].name,name);assert.equal(before[index].checksum,checksum,'Published migration checksum: '+name);continue;}
  await client.query(sql);await client.query('INSERT INTO app_meta.migrations(name,checksum) VALUES($1,$2)',[name,checksum]);
 }
 return{before,sourceCount:names.length};
}

export async function storedFunctionDefinition(client,signature){
 return (await client.query('SELECT pg_get_functiondef(to_regprocedure($1)) AS definition',[signature])).rows[0].definition;
}
