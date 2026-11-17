import fs from 'node:fs';
import crypto from 'node:crypto';
import {parseEnv} from 'node:util';
import {fileURLToPath} from 'node:url';
import {authConfig} from '../backend/auth/config.mjs';
// Normal trusted local setup: keys are generated into the existing ignored file,
// never displayed, accepted from command arguments or copied to browser config.
export function configureLocalAuth(){
 const file=new URL('../.env.runtime',import.meta.url),text=fs.existsSync(file)?fs.readFileSync(file,'utf8'):'',saved=parseEnv(text),env={...process.env,...saved};
 const values={LOCAL_AUTH_ENABLED:'true',BACKEND_PUBLIC_URL:env.BACKEND_PUBLIC_URL||'http://localhost:3000',WEB_ORIGIN:env.WEB_ORIGIN||'http://localhost:5173',AUTH_ENCRYPTION_KEY:env.AUTH_ENCRYPTION_KEY||crypto.randomBytes(32).toString('base64'),AUDIT_HMAC_KEY:env.AUDIT_HMAC_KEY||crypto.randomBytes(32).toString('base64'),AUTH_KEY_ID:env.AUTH_KEY_ID||'auth-v1',AUDIT_KEY_ID:env.AUDIT_KEY_ID||'audit-v1',AUDIT_REGION:env.AUDIT_REGION||'global'};
 const settings=authConfig({...env,...values},values.WEB_ORIGIN);
 let updated=text;
 for(const [key,value]of Object.entries(values))if(saved[key]!==value){const line=key+'='+value,pattern=new RegExp('^'+key+'=.*$','m');updated=pattern.test(updated)?updated.replace(pattern,()=>line):updated+(updated.endsWith('\n')?'':'\n')+line+'\n';}
 if(updated!==text)fs.writeFileSync(file,updated,{mode:0o600});
 return settings;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){configureLocalAuth();console.log('Local sign-in configuration prepared. Restart the backend to load it.');}
