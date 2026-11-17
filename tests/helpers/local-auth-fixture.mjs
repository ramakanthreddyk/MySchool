import crypto from 'node:crypto';
import {fixture} from './auth-fixture.mjs';
import {localAuthStore} from '../../backend/auth/local-store.mjs';
import {provisionLocalCredential} from '../../backend/auth/local-provision.mjs';
import {authHttp} from '../../backend/auth/http.mjs';
import {createApp} from '../../backend/app.mjs';
import {grantLocalIdentity} from '../../database/access.mjs';
export async function localFixture({webOrigin='http://localhost:5173',oidc=false,mfaAcrValues=[],strongAcrValues=[]}={}){
 const f=await fixture({webOrigin,mfaAcrValues,strongAcrValues});f.settings.localEnabled=true;
 await f.admin(c=>grantLocalIdentity(c,'identity_runtime'));
 const temporary='Temporary-'+crypto.randomBytes(20).toString('base64url'),login='synthetic.local';
 await f.admin(c=>provisionLocalCredential(c,f.settings,{userId:f.user,login,temporaryPassword:temporary}));
 const local=localAuthStore(f.pool,f.settings),api=createApp({pool:f.pool,webOrigin,auth:authHttp({settings:f.settings,store:f.store,provider:oidc?f.provider:null,local})});
 await new Promise(resolve=>api.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+api.address().port;
 async function post(path,body,{cookie,headers={}}={}){return fetch(base+path,{method:'POST',headers:{Origin:webOrigin,'X-Requested-With':'MySchool','Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},body:JSON.stringify(body)});}
 const originalClose=f.close;
 return{...f,base,local,login,oidcLogin:f.login,temporary,post,close:async()=>{await new Promise(resolve=>api.close(resolve));await originalClose();}};
}
export const responseCookie=(response,kind='session')=>response.headers.getSetCookie().find(s=>s.startsWith('myschool_'+kind+'=')&&!s.includes('Max-Age=0'))?.split(';')[0];
