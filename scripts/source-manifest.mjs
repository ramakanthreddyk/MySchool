import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export function sourceManifest(root=process.cwd()){
 const sources={};
 function walk(relative){for(const name of fs.readdirSync(path.join(root,relative)).sort()){const file=path.join(relative,name);if(fs.statSync(path.join(root,file)).isDirectory())walk(file);else sources[file.replaceAll('\\','/')]=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');}}
 for(const directory of ['database','backend','frontend','tests','scripts'])walk(directory);
 for(const file of ['package.json','package-lock.json',...fs.readdirSync(path.join(root,'planning/contracts')).filter(n=>n.endsWith('.cjs')||n.endsWith('.json')&&!['implementation-tasks.json','evidence-register.json','schema-review-inventory.json','end-to-end-flows.json'].includes(n)).sort().map(n=>'planning/contracts/'+n)])sources[file]=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
 return sources;
}
export function assertUnchanged(before,after){
 const changed=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(name=>before[name]!==after[name]).sort();
 if(changed.length)throw Error('Source changed during verification; retain artifacts without passing checkpoint: '+changed.join(', '));
}
