import crypto from 'node:crypto';
import {promisify} from 'node:util';
import {AuthError} from './store.mjs';
const derive=promisify(crypto.scrypt),options={N:131072,r:8,p:1,maxmem:192*1024*1024};
const dummySalt=Buffer.alloc(32,19),dummyVerifier=Buffer.alloc(64,23);
let running=0;
export function username(value){
 if(typeof value!=='string'||value.length>64)throw new AuthError('VALIDATION_FAILED',422);
 const name=value.trim().toLowerCase();
 if(!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(name))throw new AuthError('VALIDATION_FAILED',422);
 return name;
}
export function password(value,{newPassword=false}={}){
 if(typeof value!=='string'||Buffer.byteLength(value)>512||[...value].length>128||value.includes('\0')||!value.length)throw new AuthError('VALIDATION_FAILED',422);
 const normalized=value.normalize('NFC');
 if(newPassword&&([...normalized].length<15||/^(.)\1+$/.test(normalized)||new Set(['passwordpassword','123456789012345','qwertyuiopasdfgh','letmeinletmeinletmein']).has(normalized.toLowerCase())))throw new AuthError('WEAK_PASSWORD',422);
 return normalized;
}
async function key(value,salt){
 if(running>=2)throw new AuthError('RATE_LIMITED',429);
 ++running;try{return await derive(value,salt,64,options);}finally{--running;}
}
export async function passwordHash(value){const salt=crypto.randomBytes(32);return{salt,verifier:await key(password(value,{newPassword:true}),salt)};}
export async function passwordMatches(value,source){
 const actual=await key(password(value),source?Buffer.from(source.salt,'hex'):dummySalt);
 return crypto.timingSafeEqual(actual,source?Buffer.from(source.verifier,'hex'):dummyVerifier)&&!!source;
}
