// Targeted regeneration preserves unrelated specifications/task progress.
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'../planning/contracts');
const read=n=>JSON.parse(fs.readFileSync(path.join(root,n),'utf8'));
const api=read('openapi.json'),catalogue=read('operations.json'),ui=read('modules-ui.json');
require('../planning/contracts/purpose-grant-contracts.cjs')({api,catalogue,ui});
for(const [file,value]of [['openapi.json',api],['operations.json',catalogue],['modules-ui.json',ui]])fs.writeFileSync(path.join(root,file),JSON.stringify(value,null,2)+'\n');
