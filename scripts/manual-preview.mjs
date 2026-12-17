import net from 'node:net';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as pause} from 'node:timers/promises';
import {config,port} from '../backend/config.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const scripts=JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url))).scripts;
let backend,web,closing=false;

/** Read only public readiness/configuration endpoints, never database credentials. */
async function probe(origin,path){
 try{const response=await fetch(origin+path,{signal:AbortSignal.timeout(3000)});return response.ok?await response.json():null;}catch{return null;}
}

/** Reject occupied configured ports instead of silently choosing another port. */
async function requireFreePort(host,number,label){
 const listener=net.createServer();
 try{await new Promise((resolve,reject)=>{listener.once('error',reject);listener.listen(number,host,resolve);});}
 catch{throw Error(label+' port is unavailable. Stop the existing local task, then run npm run dev again. Ports were not changed.');}
 finally{if(listener.listening)await new Promise(resolve=>listener.close(resolve));}
}

/** Run the canonical service script directly so shutdown owns each Node process. */
function startService(name){
 const command=/^node --env-file=\.env\.runtime ([\w/.-]+\.mjs)$/.exec(scripts[name]||'');
 if(!command)throw Error('The '+name+' script must use the standard .env.runtime Node command.');
 const child=spawn(process.execPath,['--env-file=.env.runtime',command[1]],{cwd:root,env:process.env,stdio:'inherit',windowsHide:true});
 child.once('error',()=>{console.error('The '+name+' process could not start.');close().finally(()=>{process.exitCode=1;});});
 child.once('exit',()=>{if(!closing){console.error('The '+name+' process stopped; stopping its companion.');close().finally(()=>{process.exitCode=1;});}});
 return child;
}

/** Wait for migrations/readiness before starting the companion frontend. */
async function waitForReady(child,origin,path,accept,timeout){
 const deadline=Date.now()+timeout;
 while(!closing&&Date.now()<deadline){
  if(child.exitCode!==null||child.signalCode!==null)throw Error('A local service exited before readiness.');
  const result=await probe(origin,path);
  if(closing||child.exitCode!==null||child.signalCode!==null)break;
  if(result&&accept(result))return;
  await pause(250);
 }
 throw Error('Local startup did not become ready. Check service messages and .env.runtime; no alternate ports were used.');
}

/** Stop only processes created by this command, with a bounded shutdown wait. */
async function stopChild(child){
 if(!child||child.exitCode!==null||child.signalCode!==null)return;
 await new Promise(resolve=>{const timer=setTimeout(()=>{child.kill('SIGKILL');resolve();},5000);child.once('exit',()=>{clearTimeout(timer);resolve();});child.kill('SIGTERM');});
}

/** Keep Ctrl+C and service failures from leaving half the application running. */
async function close(){if(closing)return;closing=true;await Promise.all([stopChild(web),stopChild(backend)]);}

process.once('SIGINT',()=>{close().finally(()=>process.exit(0));});
process.once('SIGTERM',()=>{close().finally(()=>process.exit(0));});

try{
 const settings=config(),webPort=port(process.env.WEB_PORT,5173),webHost=process.env.WEB_HOST||'127.0.0.1';
 const backendOrigin=new URL(process.env.BACKEND_URL||process.env.BACKEND_PUBLIC_URL||'http://localhost:'+settings.port).origin;
 const webOrigin=new URL(settings.webOrigin).origin;
 if(!['localhost','127.0.0.1','[::1]'].includes(new URL(backendOrigin).hostname)||!['localhost','127.0.0.1','[::1]'].includes(new URL(webOrigin).hostname))throw Error('Local startup requires loopback BACKEND_URL and WEB_ORIGIN in .env.runtime.');
 if(Number(new URL(backendOrigin).port||80)!==settings.port||Number(new URL(webOrigin).port||80)!==webPort||settings.port===webPort)throw Error('PORT, WEB_PORT, BACKEND_URL and WEB_ORIGIN must describe two different matching local service ports in .env.runtime.');
 let ready,currentWeb;
 for(let attempt=0;attempt<3;attempt++){
  [ready,currentWeb]=await Promise.all([probe(backendOrigin,'/health/ready'),probe(webOrigin,'/config.json')]);
  if(ready?.status==='ready'&&currentWeb?.backendUrl===backendOrigin||!ready&&!currentWeb)break;
  await pause(250);
 }
 if(ready?.status==='ready'&&currentWeb?.backendUrl===backendOrigin){
  console.log('MySchool is already running at '+webOrigin+'. No extra processes or ports were created.');
  console.log('To reload configuration, stop the existing server tasks and run npm run dev again.');
 }else{
  await Promise.all([requireFreePort(settings.host,settings.port,'Backend'),requireFreePort(webHost,webPort,'Frontend')]);
  console.log('Starting MySchool from .env.runtime. Existing users and passwords are not changed.');
  backend=startService('start');
  await waitForReady(backend,backendOrigin,'/health/ready',value=>value.status==='ready',90000);
  web=startService('web');
  await waitForReady(web,webOrigin,'/config.json',value=>value.backendUrl===backendOrigin,20000);
  console.log('MySchool ready: '+webOrigin+' | Backend: '+backendOrigin);
  console.log('Use the test login stored in .env.runtime. Press Ctrl+C to stop both services.');
 }
}catch(error){console.error(error.message);await close();process.exitCode=1;}
