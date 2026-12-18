import {copyFile,mkdir,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {files} from '../frontend/public-files.mjs';

const api=new URL(process.env.BACKEND_URL || '');
if(api.protocol!=='https:' || api.username || api.password || api.href!==api.origin+'/'){
  throw Error('BACKEND_URL must be the public HTTPS Railway origin only');
}
const output='.vercel/output';
const assets=join(output,'static');
await mkdir(assets,{recursive:true});
for(const [route,file] of Object.entries(files)){
  if(file==='index.html' && route!=='/') continue;
  const target=join(assets,route==='/'?'index.html':route);
  await mkdir(dirname(target),{recursive:true});
  await copyFile(new URL('../frontend/'+file,import.meta.url),target);
}
// Empty backendUrl selects the browser origin, including on custom domains.
await writeFile(join(assets,'config.json'),JSON.stringify({backendUrl:'',familyPortalEnabled:true}));
const routes=[
  {src:'^/(.*)$',headers:{
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'"
  },continue:true},
  // Keep /api/*-client.js local. Only versioned API requests go upstream.
  {src:'^/((?:api/v1|auth|health)/.*)$',dest:api.origin+'/$1'},
  {src:'^/(?:login|logout|session|select-tenant|platform/onboarding|tenants/.*)?$',dest:'/index.html'},
  {handle:'filesystem'}
];
await writeFile(join(output,'config.json'),JSON.stringify({version:3,routes},null,2));
