const fs=require('fs'),path=require('path');const root=__dirname;
const read=n=>JSON.parse(fs.readFileSync(path.join(root,n),'utf8').replace(/^\uFEFF/,''));
const schema=read('implementation-schema.json'),api=read('openapi.json'),ui=read('modules-ui.json'),catalogue=read('operations.json'),wf=read('workflow-contracts.json'),payload=read('payload-registry.json'),fields=read('field-policy.json'),trace=read('table-traceability.json');
const issues=[];const check=(ok,message)=>{if(!ok)issues.push(message)};
const tables=new Map(schema.tables.map(t=>[t.name,t]));const permissionKeys=new Set(catalogue.permissions.map(p=>p.key));
const apiOps=new Map();
function walk(value,where){if(!value||typeof value!=='object')return;if(value.$ref){const pointer=value.$ref;check(pointer.startsWith('#/'),`${where}: nonlocal reference`);const found=pointer.slice(2).split('/').reduce((v,k)=>v?.[k],api);check(!!found,`${where}: unresolved ${pointer}`)}for(const[k,v]of Object.entries(value))walk(v,where+'.'+k)}
walk(api,'OpenAPI');
for(const[url,item]of Object.entries(api.paths))for(const[method,o]of Object.entries(item)){
 check(!apiOps.has(o.operationId),`Duplicate operation ID ${o.operationId}`);apiOps.set(o.operationId,{url,method,...o});
 const vars=[...url.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
 for(const v of vars)check(o.parameters?.some(p=>p.in==='path'&&p.name===v&&p.required),`${o.operationId}: missing path parameter ${v}`);
 check(permissionKeys.has(o['x-permission']),`${o.operationId}: undeclared permission ${o['x-permission']}`);
 check(o.responses&&Object.keys(o.responses).length,`${o.operationId}: missing responses`);
 if(o.requestBody)check(o.requestBody.required,`${o.operationId}: request body must be explicit required`);
}
const ids=new Set();for(const o of catalogue.operations){check(!ids.has(o.id),`Duplicate catalogue ID ${o.id}`);ids.add(o.id);check(apiOps.has(o.id),`Operation absent from API ${o.id}`);const a=apiOps.get(o.id);check(a?.url===o.path&&a?.method===o.method,`Catalogue/API mismatch ${o.id}`);if(o.table)check(tables.has(o.table),`Unknown operation table ${o.table}`);check(permissionKeys.has(o.permission),`Unknown action permission ${o.permission}`)}
for(const id of apiOps.keys())check(ids.has(id),`API operation missing from catalogue ${id}`);
for(const s of ui.screens){check(ui.modules.some(m=>m.id===s.module),`Unknown screen module ${s.id}`);for(const id of s.operations)check(apiOps.has(id),`Screen ${s.id}: missing operation ${id}`);check(s.states.includes('stale_conflict')&&s.states.includes('permission_denied'),`Screen ${s.id}: missing required states`)}
for(const s of ui.portal_screens||[])for(const id of s.operations)check(apiOps.has(id),`Portal screen ${s.id}: missing operation ${id}`);
check(ui.modules.length===24,'Expected 24 target feature groups');
for(const m of ui.modules){check(ui.screens.some(s=>s.module===m.id),`No screens ${m.id}`);check(catalogue.operations.some(o=>o.module===m.id),`No APIs ${m.id}`);check(trace.tables.some(t=>t.module===m.id),`No table trace ${m.id}`)}
for(const t of schema.tables){check(trace.tables.filter(x=>x.table===t.name).length===1,`Table not traced exactly once ${t.name}`);const f=fields.tables.find(x=>x.table===t.name);check(f?.fields.length===t.columns.length,`Field policy incomplete ${t.name}`);for(const c of t.columns)if(c.type==='jsonb')check(payload.slots.some(p=>p.slot===`${t.name}.${c.name}`&&api.components.schemas[p.schema]),`JSON schema absent ${t.name}.${c.name}`);for(const rule of t.unique_rules||[])if(rule.nulls_not_distinct)check(rule.columns.some(n=>t.columns.find(c=>c.name===n).nullable),`Unneeded NULL rule ${t.name}`)}
for(const t of trace.tables){check(t.write_operations.length||t.owner_parent_operations.length||t.internal_writer,`Persistence has no writer ${t.table}`);for(const id of [...t.write_operations,...t.owner_parent_operations])check(ids.has(id),`Persistence ${t.table}: unknown writer ${id}`)}
for(const contract of wf.contracts){const o=catalogue.operations.find(o=>o.id===contract.operation);check(!!o,`Workflow has no operation ${contract.id}`);const t=tables.get(o?.table);const states=t?.columns.find(c=>['status','state'].includes(c.name))?.allowed_values||[];for(const state of contract.from)check(state==='*'||states.includes(state),`Workflow ${contract.id}: invalid source ${state}`);check(contract.to==='='||states.includes(contract.to),`Workflow ${contract.id}: invalid target ${contract.to}`);check(!!api.components.schemas[contract.required_schema],`Workflow input missing ${contract.id}`)}
for(const o of catalogue.operations.filter(o=>o.workflow))check(wf.contracts.some(w=>w.id===o.workflow),`Workflow missing ${o.workflow}`);
for(const [name,s]of Object.entries(api.components.schemas))if(s.type==='object'){check(s.additionalProperties===false,`Unbounded schema ${name}`);for(const n of s.required||[])check(s.properties?.[n],`${name}: unknown required field ${n}`)}
for(const p of catalogue.permissions)check(p.roles?.length||p.principal_types?.length,`Permission has no eligible role/principal policy ${p.key}`);
if(issues.length){console.error(issues.join('\n'));process.exitCode=1}else console.log(`PASS: ${ui.modules.length} modules, ${ui.screens.length} root screen specifications, ${apiOps.size} API operations, ${wf.contracts.length} workflows, ${payload.slots.length} JSON slots and ${schema.tables.length} table/field mappings. Structural planning checks only; runtime and provider evidence remain separate.`);
