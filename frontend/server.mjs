import http from 'node:http';
import fs from 'node:fs/promises';
import {url,port} from '../backend/config.mjs';
import {setupRoute} from './setup-routing.js';
import {familyRoute} from './family-routing.js';
import {workspaceRoute} from './workspace-routing.js';
const backendUrl=url(process.env.BACKEND_URL||process.env.BACKEND_PUBLIC_URL,'BACKEND_URL or BACKEND_PUBLIC_URL',['http:','https:']);
const parsed=new URL(backendUrl);if(parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!=='/')throw Error('BACKEND_URL must be a public origin without credentials/path/query/fragment');
const files={'/':'index.html','/login':'index.html','/logout':'index.html','/session':'index.html','/select-tenant':'index.html','/app.js':'app.js','/family-portal.js':'family-portal.js','/guardian-purposes.js':'guardian-purposes.js','/api-client.js':'api-client.js','/api-routes.js':'api-routes.js','/setup.js':'setup.js','/guardian-contacts.js':'guardian-contacts.js','/evidence.js':'evidence.js','/account-invitations.js':'account-invitations.js','/setup-routing.js':'setup-routing.js','/setup-fields.js':'setup-fields.js','/setup-meta.js':'setup-meta.js','/style.css':'style.css','/school-dashboard.js':'school-dashboard.js','/school-dashboard-data.js':'school-dashboard-data.js','/school-dashboard-permissions.js':'school-dashboard-permissions.js','/school-dashboard-state.js':'school-dashboard-state.js'};
Object.assign(files,{'/onboarding.js':'onboarding.js','/platform/onboarding':'index.html'});
files['/employee-access.js']='employee-access.js';
files['/employee-direct-role.js']='employee-direct-role.js';
files['/user-access.js']='user-access.js';
files['/school-readiness.js']='school-readiness.js';
files['/employee-invitations.js']='employee-invitations.js';
files['/school-operations.js']='school-operations.js';
files['/timetable-admin.js']='timetable-admin.js';
files['/school-attendance.js']='school-attendance.js';
files['/analysis-results.js']='analysis-results.js';
files['/shared/grade-points.js']='../shared/grade-points.js';
files['/student-report.js']='student-report.js';
files['/school-staff-logins.js']='school-staff-logins.js';
files['/parent-login.js']='parent-login.js';
files['/admin-parent-relationship.js']='admin-parent-relationship.js';
files['/family-routing.js']='family-routing.js';
files['/enrolment-lifecycle.js']='enrolment-lifecycle.js';
files['/academic-rollover.js']='academic-rollover.js';
files['/local-identity.js']='local-identity.js';
files['/workspace.js']='workspace.js';
files['/workspace-routing.js']='workspace-routing.js';
files['/ui.js']='ui.js';
files['/ui-feedback.js']='ui-feedback.js';
files['/components.css']='components.css';
for(const name of ['identity','employee','guardian','evidence','school','session'])files['/api/'+name+'-client.js']='api/'+name+'-client.js';
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');
 let route;
 try{route=new URL(req.url,'http://localhost').pathname;}
 catch{res.writeHead(400);res.end();return;}
 res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' "+parsed.origin+"; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'");
 if(req.method!=='GET'){res.writeHead(405);res.end();return;}
 if(route==='/config.json'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({backendUrl:backendUrl.replace(/\/$/,''),familyPortalEnabled:true}));return;}
 const file=files[route]||(setupRoute(route)||familyRoute(route)||workspaceRoute(route)||/^\/tenants\/[0-9a-f-]{36}\/select-school$/.test(route)?'index.html':null);
 if(!file){res.writeHead(404);res.end();return;}
 try{const body=await fs.readFile(new URL(file,import.meta.url));res.setHeader('Content-Type',route.endsWith('.js')?'text/javascript':route.endsWith('.css')?'text/css':'text/html');res.end(body);}catch{res.writeHead(500);res.end();}
});
const listenHost=process.env.WEB_HOST||'127.0.0.1',listenPort=port(process.env.WEB_PORT,5173);
/**
 * Treat an already-running copy of this configured frontend as a no-op instead of
 * crashing with an unhandled EADDRINUSE stack trace. An unrelated port owner still fails.
 */
async function handleListenError(error){
 if(error?.code!=='EADDRINUSE'){console.error('Frontend listener error:',error?.code||'UNKNOWN',error?.message||'Unknown error');process.exitCode=1;return;}
 const probeHost=['0.0.0.0','::'].includes(listenHost)?'127.0.0.1':listenHost;
 try{
  const response=await fetch(`http://${probeHost}:${listenPort}/config.json`,{signal:AbortSignal.timeout(2000)});
  const current=await response.json();
  if(response.ok&&current?.backendUrl===backendUrl.replace(/\/$/,'')){console.log(`MySchool frontend is already running at http://${probeHost}:${listenPort}. No second frontend was started.`);return;}
 }catch{}
 console.error(`Frontend port ${listenPort} is already used by another process. Stop the MySchool combined runner before starting it again.`);
 process.exitCode=1;
}
server.on('error',handleListenError);
server.listen(listenPort,listenHost,()=>console.log('Web foundation listening; backend URL is runtime configuration.'));
