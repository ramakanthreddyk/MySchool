import fs from 'node:fs';
import {compile} from './generate.mjs';
const stage=JSON.parse(fs.readFileSync(new URL('../planning/contracts/access-runtime.json',import.meta.url)));
fs.writeFileSync(new URL('./migrations/0009_activation.sql',import.meta.url),compile(['policy_bindings'],{existing:stage.installed_tables.filter(t=>t!=='policy_bindings')})+fs.readFileSync(new URL('./activation-constraints.sql',import.meta.url),'utf8'),{flag:'wx'});
