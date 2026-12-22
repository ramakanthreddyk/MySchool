import crypto from 'node:crypto';
import * as oidc from 'openid-client';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../../database/migrate.mjs';
import {grantAccess} from '../../database/access.mjs';
import {oidcAdapter} from '../../backend/auth/oidc.mjs';
import {authStore} from '../../backend/auth/store.mjs';
import {authHttp} from '../../backend/auth/http.mjs';
import {createApp} from '../../backend/app.mjs';
export const tenantA='10000000-0000-0000-0000-000000000001',tenantB='10000000-0000-0000-0000-000000000002';
const pair=crypto.generateKeyPairSync('rsa',{modulusLength:2048});const jwk={...pair.publicKey.export({format:'jwk'}),kid:'fixture-key',alg:'RS256',use:'sig'};
const issuer='https://fixture.example.test/issuer';
export async function fixture({webOrigin='http://localhost:5173',mfaAcrValues=[],strongAcrValues=[]}={}){
 const db=new PGlite();await migrate(db); // Real migration lock path, not disabled.
 const user=(await db.query("INSERT INTO app.users(display_name,status,locale,security_version) VALUES ('Fixture','active','en',1) RETURNING id")).rows[0].id;
 await db.query('INSERT INTO app.external_identities(user_id,issuer,subject,verified_at) VALUES ($1,$2,$3,now())',[user,issuer,'subject-one']);
 await db.query("INSERT INTO app.currencies(code,name,minor_units,active) VALUES ('USD','Dollar',2,true)");
 for(const t of [tenantA,tenantB])await db.query("INSERT INTO app.organisations(id,name,region,timezone,status,data_residency_region,default_currency) VALUES ($1,$2,'US','UTC','active','US','USD')",[t,t===tenantA?'Tenant A':'Tenant B']);
 const member=(await db.query("INSERT INTO app.tenant_memberships(tenant_id,user_id,status,effective_from,access_version) VALUES ($1,$2,'active',now()-interval '1 day',1) RETURNING id",[tenantA,user])).rows[0].id;
 await db.exec('CREATE ROLE identity_runtime NOSUPERUSER NOBYPASSRLS');await grantAccess(db,'identity_runtime');await db.exec('SET ROLE identity_runtime');
 // Owner queries explicitly preserve calendar dates; the fixture must honour the same pg parser.
 const query=(...args)=>typeof args[0]==='object'?db.query(args[0].text,args[0].values,args[0].types?{parsers:{1082:args[0].types.getTypeParser(1082,'text')}}:undefined):db.query(...args);
 const pool={query,connect:async()=>({query,release(){}})};
 const settings={issuer,clientId:'fixture-client',clientSecret:'fixture-secret',redirectUri:'http://localhost/auth/callback',publicOrigin:'http://localhost',webOrigin,secure:false,encryptionKey:crypto.randomBytes(32),auditKey:crypto.randomBytes(32),encryptionKeyId:'fixture-v1',auditKeyId:'fixture-audit-v1',auditRegion:'fixture',sessionSeconds:3600};
 const config=new oidc.Configuration({issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',jwks_uri:issuer+'/jwks',end_session_endpoint:issuer+'/logout',response_types_supported:['code'],id_token_signing_alg_values_supported:['RS256']},settings.clientId,settings.clientSecret);
 const codes=new Map();let exchanges=0;
 config[oidc.customFetch]=async(input,options)=>{
  const target=String(input);
  if(target===issuer+'/jwks')return Response.json({keys:[jwk]});
  if(target!==issuer+'/token')throw Error('Unexpected fixture network request');
  exchanges++;
  const form=new URLSearchParams(options.body);const entry=codes.get(form.get('code'));codes.delete(form.get('code'));
  if(!entry||crypto.createHash('sha256').update(form.get('code_verifier')||'').digest('base64url')!==entry.challenge)return Response.json({error:'invalid_grant'},{status:400});
  const now=Math.floor(Date.now()/1000);const claims={iss:issuer,sub:'subject-one',aud:settings.clientId,iat:now,exp:now+3600,nonce:entry.nonce,sid:'fixture-provider-session',...entry.overrides};
  const header=Buffer.from(JSON.stringify({alg:'RS256',kid:'fixture-key'})).toString('base64url'),payload=Buffer.from(JSON.stringify(claims)).toString('base64url');
  let signature=crypto.sign('RSA-SHA256',Buffer.from(header+'.'+payload),pair.privateKey).toString('base64url');if(entry.invalidSignature)signature=Buffer.alloc(256).toString('base64url');
  return Response.json({token_type:'Bearer',access_token:'fixture-never-used',expires_in:3600,id_token:header+'.'+payload+'.'+signature});
 };
 Object.assign(settings,{mfaAcrValues,strongAcrValues});
 const provider=oidcAdapter(config,settings),store=authStore(pool,settings);
 const server=createApp({pool,webOrigin:settings.webOrigin,auth:authHttp({settings,store,provider})});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 async function begin(){const response=await fetch(base+'/auth/login',{redirect:'manual'});const authorization=new URL(response.headers.get('Location'));const browser=response.headers.get('Set-Cookie').split(';')[0];return{authorization,browser,response};}
 function callbackUrl(attempt,{overrides={},invalidSignature=false,wrongChallenge=false}={}){const code=crypto.randomUUID();codes.set(code,{nonce:attempt.authorization.searchParams.get('nonce'),challenge:wrongChallenge?'wrong-challenge':attempt.authorization.searchParams.get('code_challenge'),overrides,invalidSignature});return base+'/auth/callback?state='+attempt.authorization.searchParams.get('state')+'&code='+code;}
 async function login(options){const attempt=await begin();const response=await fetch(callbackUrl(attempt,options),{headers:{Cookie:attempt.browser},redirect:'manual'});return{response,session:response.headers.getSetCookie().find(x=>x.startsWith('myschool_session='))?.split(';')[0],attempt};}
 async function admin(work){await db.exec('RESET ROLE');try{return await work(db);}finally{await db.exec('SET ROLE identity_runtime');}}
 return{db,pool,settings,store,provider,server,base,user,member,begin,callbackUrl,login,admin,exchanges:()=>exchanges,close:async()=>{await new Promise(r=>server.close(r));await db.close();}};
}

/** Playwright routes only the first request in a redirect chain. Keep the real
 * login cookie and state, substituting the local issuer callback before DNS. */
export async function routeFixtureLogin(page,fixture,claims=()=>({})){
 await page.route('**/auth/login*',async route=>{
  const response=await route.fetch({maxRedirects:0});
  if(response.status()!==302)return route.fulfill({response});
  const headers=response.headers(),authorization=new URL(headers.location);
  if(authorization.origin!=='https://fixture.example.test'||authorization.pathname!=='/issuer/authorize')throw Error('Unexpected test issuer');
  headers.location=fixture.callbackUrl({authorization},claims());
  await route.fulfill({response,headers});
 });
}
