import fs from 'node:fs';
import crypto from 'node:crypto';
const schema=JSON.parse(fs.readFileSync(new URL('../planning/contracts/implementation-schema.json',import.meta.url)));
export const foundation=['currencies','organisations','users','tenant_memberships','schools'];
const quote=n=>'"'+n.replaceAll('"','""')+'"';
const key=(table,kind,n)=>quote(kind+'_'+crypto.createHash('sha256').update(table+':'+kind+':'+n).digest('hex').slice(0,20));
export function compile(names,{existing=[],deferredTargets=[]}={}){
 const tables=schema.tables.filter(t=>names.includes(t.name));
 if(tables.length!==new Set(names).size)throw Error('Unknown/duplicate table selection');
 for(const name of existing)if(!schema.tables.some(t=>t.name===name)||names.includes(name))throw Error('Invalid existing-table declaration');
 for(const target of deferredTargets)if(!schema.tables.some(t=>t.name===target)||names.includes(target)||existing.includes(target))throw Error('Invalid deferred target');
 for(const t of tables)for(const f of t.foreign_keys)if(!names.includes(f.referenced_table)&&!existing.includes(f.referenced_table)){
  if(!deferredTargets.includes(f.referenced_table))throw Error('Missing dependency '+f.referenced_table);
  if(f.columns.filter(c=>c!=='tenant_id').some(n=>!t.columns.find(c=>c.name===n)?.nullable))throw Error('Required reference cannot be deferred');
 }
 const out=['CREATE SCHEMA IF NOT EXISTS app;'];
 for(const t of tables){
  const columns=t.columns.map(c=>{
   if(!/^(uuid|text|bytea|boolean|integer|bigint|smallint|date|timestamptz|jsonb|numeric\(\d+,\d+\)|varchar\(\d+\)|char\(\d+\))$/.test(c.type))throw Error('Unsupported SQL type '+c.type);
   let value='';if(c.default!==undefined){if(typeof c.default==='number'||typeof c.default==='boolean')value=String(c.default);else if(['now()','gen_random_uuid()'].includes(c.default))value=c.default;else if(c.allowed_values?.includes(c.default))value="'"+c.default.replaceAll("'","''")+"'";else throw Error('Unreviewed default '+c.default);}
   return quote(c.name)+' '+c.type+(c.nullable?'':' NOT NULL')+(value?' DEFAULT '+value:'');
  });
  columns.push('PRIMARY KEY ('+t.primary_key.map(quote).join(',')+')');
  (t.unique_rules||[]).forEach((u,n)=>columns.push('CONSTRAINT '+key(t.name,'uq',n)+' UNIQUE '+(u.nulls_not_distinct?'NULLS NOT DISTINCT ':'')+'('+u.columns.map(quote).join(',')+')'));
  t.implementation_constraints.filter(c=>c.kind==='sql_check').forEach((c,n)=>columns.push('CONSTRAINT '+key(t.name,'ck',n)+' CHECK ('+c.expression+')'));
  out.push('CREATE TABLE app.'+quote(t.name)+' (\n'+columns.join(',\n')+'\n);');
 }
 for(const t of tables){
  t.foreign_keys.forEach((f,n)=>{if(deferredTargets.includes(f.referenced_table)){out.push('ALTER TABLE app.'+quote(t.name)+' ADD CONSTRAINT '+key(t.name,'deferred',n)+' CHECK ('+f.columns.filter(c=>c!=='tenant_id').map(c=>quote(c)+' IS NULL').join(' AND ')+');');return;}out.push('ALTER TABLE app.'+quote(t.name)+' ADD CONSTRAINT '+key(t.name,'fk',n)+' FOREIGN KEY ('+f.columns.map(quote).join(',')+') REFERENCES app.'+quote(f.referenced_table)+' ('+f.referenced_columns.map(quote).join(',')+') ON DELETE RESTRICT ON UPDATE RESTRICT;');});
  (t.indexes||[]).forEach((i,n)=>out.push('CREATE INDEX '+key(t.name,'ix',n)+' ON app.'+quote(t.name)+' ('+i.columns.map(quote).join(',')+');'));
  if(t.scope==='tenant')out.push('ALTER TABLE app.'+quote(t.name)+' ENABLE ROW LEVEL SECURITY;','ALTER TABLE app.'+quote(t.name)+' FORCE ROW LEVEL SECURITY;','CREATE POLICY tenant_boundary ON app.'+quote(t.name)+" USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);");
 }
 return out.join('\n')+'\n';
}
if(process.argv[1]===new URL(import.meta.url).pathname.slice(1).replaceAll('/','\\')||process.argv[1]?.endsWith('generate.mjs')){
 fs.mkdirSync(new URL('./migrations/',import.meta.url),{recursive:true});
 fs.writeFileSync(new URL('./migrations/0001_foundation.sql',import.meta.url),compile(foundation),{flag:'wx'});
 console.log('Generated dependency-closed five-table foundation. Published migrations must never be regenerated after deployment.');
}
