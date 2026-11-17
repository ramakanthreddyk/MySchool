import {url} from '../config.mjs';
export function workerRole(env){
 if(!env.WORKER_DATABASE_URL)return undefined;
 const worker=new URL(url(env.WORKER_DATABASE_URL,'WORKER_DATABASE_URL',['postgres:','postgresql:']));
 if(!worker.username)throw Error('Worker database URL requires a dedicated role');
 if(env.DATABASE_URL){const app=new URL(env.DATABASE_URL);if(worker.hostname!==app.hostname||(worker.port||'5432')!==(app.port||'5432')||worker.pathname!==app.pathname)throw Error('Worker and backend must use the same database');}
 const role=decodeURIComponent(worker.username);if(!/^[a-zA-Z_][a-zA-Z0-9_-]{0,62}$/.test(role))throw Error('Invalid worker role name');return role;
}
export function workerSettings(env){
 const role=workerRole(env);if(!role)throw Error('WORKER_DATABASE_URL is required');
 const auditKey=Buffer.from(env.AUDIT_HMAC_KEY||'','base64');if(auditKey.length!==32||auditKey.toString('base64')!==env.AUDIT_HMAC_KEY)throw Error('Audit key is required');
 const auditKeyId=env.AUDIT_KEY_ID||'audit-v1';if(!/^[a-zA-Z0-9_-]{1,64}$/.test(auditKeyId))throw Error('Invalid audit key ID');
 return{workerRole:role,auditKey,auditKeyId};
}
