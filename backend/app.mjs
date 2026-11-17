import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
const migrationDir=new URL('../database/migrations/',import.meta.url);
const requiredMigrations=fs.readdirSync(migrationDir).filter(n=>/^\d{4}_[a-z0-9_]+\.sql$/.test(n)).sort().map(name=>({name,checksum:crypto.createHash('sha256').update(fs.readFileSync(new URL(name,migrationDir),'utf8')).digest('hex')}));
export function createApp({pool,webOrigin,auth=null}){
 return http.createServer(async(req,res)=>{
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Correlation-ID':crypto.randomUUID()};
  if(req.headers.origin===webOrigin){headers['Access-Control-Allow-Origin']=webOrigin;headers['Access-Control-Allow-Credentials']='true';headers.Vary='Origin';}
  const send=(status,data)=>{res.writeHead(status,headers);res.end(JSON.stringify(data));};
  let requestUrl;try{requestUrl=new URL(req.url,'http://localhost');}catch{send(400,{error:'INVALID_URL'});return;}
  const pathname=requestUrl.pathname;
  if(req.method==='OPTIONS'){if(req.headers.origin!==webOrigin){send(403,{error:'FORBIDDEN_ORIGIN'});return;}res.writeHead(204,{...headers,'Access-Control-Allow-Methods':'GET, POST, PATCH, PUT, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Idempotency-Key, X-Requested-With, If-Match','Access-Control-Expose-Headers':'ETag, X-Correlation-ID'});res.end();return;}
  headers['Access-Control-Expose-Headers']='ETag, X-Correlation-ID';
  if(auth&&await auth(req,res,requestUrl,headers,send))return;
  if(pathname==='/auth/status'&&req.method==='GET'){send(200,{enabled:false,local_enabled:false,oidc_enabled:false});return;}
  if(pathname.startsWith('/auth/')){send(503,{code:'AUTH_NOT_CONFIGURED',message:'Login provider is not configured.',correlation_id:headers['X-Correlation-ID']});return;}
  if(req.method!=='GET'){send(405,{error:'METHOD_NOT_ALLOWED'});return;}
  if(pathname==='/health/live'){send(200,{status:'alive'});return;}
  if(pathname==='/health/ready'){
   try{await pool.query('SELECT name,checksum FROM app_meta.migrations ORDER BY name').then(r=>{if(r.rows.length!==requiredMigrations.length||r.rows.some((row,i)=>row.name!==requiredMigrations[i].name||row.checksum!==requiredMigrations[i].checksum))throw Error('Not migrated');});send(200,{status:'ready',scope:'foundation_only'});}
   catch{send(503,{status:'not_ready'});}return;
  }
  if(pathname.startsWith('/api/')){send(401,{code:'UNAUTHENTICATED',message:'A current authorized session is required.',correlation_id:headers['X-Correlation-ID']});return;}
  send(404,{error:'NOT_FOUND'});
 });
}
