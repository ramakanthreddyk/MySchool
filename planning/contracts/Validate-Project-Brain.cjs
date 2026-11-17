const fs=require('fs'),path=require('path'),crypto=require('crypto');
const base=path.resolve(__dirname,'../..'),brain=path.join(base,'planning/brain');
const names=['access-runtime.json','auth-web.json','implementation-schema.json','openapi.json','operations.json','modules-ui.json','workflow-contracts.json','field-policy.json','payload-registry.json','events.json','route-guards.json','rbac-matrix.json'];
const snapshot=()=>Object.fromEntries(names.map(n=>[n,crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,n))).digest('hex')]));
const file=path.join(brain,'contract-snapshot.json');
if(process.argv.includes('--refresh-reviewed')){fs.writeFileSync(file,JSON.stringify({reviewed_at:new Date().toISOString(),hashes:snapshot()},null,2)+'\n');console.log('Reviewed snapshot refreshed; record reason/reviewer in change log.');}
const errors=[];
const plan=JSON.parse(fs.readFileSync(path.join(__dirname,'implementation-tasks.json')));
for(const id of ['CLIENT.stack','CLIENT.web','CLIENT.portable','CLIENT.mobile-gate','MEMORY.checkpoint'])if(!plan.tasks.some(t=>t.id===id))errors.push('Missing task '+id);
const decisions=JSON.parse(fs.readFileSync(path.join(brain,'decisions.json')));
if(new Set(decisions.decisions.map(d=>d.id)).size!==decisions.decisions.length)errors.push('Duplicate decision ID');
for(const d of decisions.decisions)if(d.task&&!plan.tasks.some(t=>t.id===d.task))errors.push('Unknown decision task '+d.task);
for(const p of ['README.md','AGENTS.md','STATUS.md','planning/README.md','planning/brain/FEATURE_GAPS.md','frontend/COMPONENTS.md']){
 const text=fs.readFileSync(path.join(base,p),'utf8');
 for(const match of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)){const target=match[1];if(!target.includes('://')&&!target.startsWith('#')&&!fs.existsSync(path.resolve(path.dirname(path.join(base,p)),target)))errors.push('Broken link '+p+' -> '+target);}
}
if(!fs.existsSync(file))errors.push('Missing reviewed snapshot');else{const saved=JSON.parse(fs.readFileSync(file)).hashes,current=snapshot();for(const n of names)if(saved[n]!==current[n])errors.push('Unreviewed contract drift '+n);}
if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log('Documentation checks passed: maintained-doc links, decision/task references and reviewed contract hashes.');
