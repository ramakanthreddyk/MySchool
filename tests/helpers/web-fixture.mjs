import {once} from 'node:events';
import {createServer} from 'node:net';
import {setTimeout as pause} from 'node:timers/promises';

/** Let isolated HTTP fixtures use the same loopback interface without sharing a port. */
export async function freePort(){
 const server=createServer();
 await once(server.listen(0,'127.0.0.1'),'listening');
 const {port}=server.address();
 await once(server.close(),'close');
 return port;
}

// Wait for the actual HTTP configuration, rather than a stdout chunk. Cold
// Windows starts can exceed five seconds; a dead/misbound process must still fail.
export async function waitForWeb(child,origin,backendUrl,{timeoutMs=20000}={}){
 let launchFailed=false,last='no response';const onError=()=>{launchFailed=true;};
 child.once('error',onError);child.stdout?.resume();child.stderr?.resume();
 const deadline=Date.now()+timeoutMs;
 try{
  while(Date.now()<deadline){
   if(launchFailed||child.exitCode!==null||child.signalCode!==null)throw Error('Web process exited before readiness');
   let response;
   try{response=await fetch(origin+'/config.json',{signal:AbortSignal.timeout(Math.max(1,Math.min(1000,deadline-Date.now())))});}catch{last='connection unavailable';}
   if(response){
    last='HTTP '+response.status;
    if(response.ok){const config=await response.json();if(config.backendUrl!==backendUrl.replace(/\/$/,''))throw Error('Web configuration does not match the fixture');return;}
   }
   await pause(100);
  }
  throw Error('Web readiness deadline exceeded: '+last);
 }finally{child.removeListener('error',onError);}
}
