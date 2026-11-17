import net from 'node:net';
import {EvidenceError,boundedBytes,evidenceFailure} from './errors.mjs';

// clamd's INSTREAM protocol: https://docs.clamav.net/manual/Usage/ClamdProtocol.html
// TCP is deliberately loopback-only. Remote deployment uses an authenticated
// local tunnel or another explicitly implemented scanner adapter.
export function clamavScanner({host='127.0.0.1',port=3310,socketPath,timeoutMs=30000,maxBytes=16*1024*1024}={}){
 if(!['127.0.0.1','::1'].includes(host)||!Number.isInteger(port)||port<1||port>65535||!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>60000||socketPath!==undefined&&(typeof socketPath!=='string'||!socketPath.length))evidenceFailure('SCANNER_CONFIG_INVALID');
 boundedBytes(Buffer.alloc(0),maxBytes);
 return Object.freeze({
  async version(){return new Promise((resolve,reject)=>{
   const socket=net.createConnection(socketPath?{path:socketPath}:{host,port});let settled=false,response=Buffer.alloc(0);
   const finish=(value,code)=>{if(settled)return;settled=true;clearTimeout(timer);socket.destroy();code?reject(new EvidenceError(code)):resolve(value);};
   const timer=setTimeout(()=>finish(null,'SCANNER_UNAVAILABLE'),Math.min(timeoutMs,5000));
   socket.on('error',()=>finish(null,'SCANNER_UNAVAILABLE'));socket.on('close',()=>{if(!settled)finish(null,'SCANNER_RESPONSE_INVALID');});
   socket.on('connect',()=>socket.write(Buffer.from('zVERSION\0')));
   socket.on('data',data=>{
    if(response.length+data.length>512){finish(null,'SCANNER_RESPONSE_INVALID');return;}response=Buffer.concat([response,data]);const end=response.indexOf(0);if(end<0)return;
    const match=/^ClamAV ([0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9_.-]+)?)\/([0-9]{1,10})\/[^\x00-\x1f]{1,100}$/.exec(response.subarray(0,end).toString());
    if(end!==response.length-1||!match||match[1].length>32||Number(match[2])<1||Number(match[2])>2147483647){finish(null,'SCANNER_RESPONSE_INVALID');return;}
    finish(Object.freeze({engine:match[1],database:Number(match[2]),label:'clamav:'+match[1]+'/'+match[2]}));
   });
  });},
  async scan(bytes){
   boundedBytes(bytes,maxBytes);
   const content=Buffer.from(bytes);
   try{return await new Promise((resolve,reject)=>{
    const socket=net.createConnection(socketPath?{path:socketPath}:{host,port});
    let settled=false,response=Buffer.alloc(0),sent=false;
    const timer=setTimeout(()=>finish(null,'SCANNER_UNAVAILABLE'),timeoutMs);
    const finish=(result,code)=>{if(settled)return;settled=true;clearTimeout(timer);socket.destroy();code?reject(new EvidenceError(code)):resolve(Object.freeze({result}));};
    socket.on('error',()=>finish(null,'SCANNER_UNAVAILABLE'));
    socket.on('close',()=>{if(!settled)finish(null,'SCANNER_UNAVAILABLE');});
    socket.on('data',data=>{
     if(response.length+data.length>4096){finish(null,'SCANNER_RESPONSE_INVALID');return;}
     response=Buffer.concat([response,data]);const end=response.indexOf(0);
     if(end<0)return;
     if(!sent||end!==response.length-1){finish(null,'SCANNER_RESPONSE_INVALID');return;}
     const text=response.subarray(0,end).toString('utf8');
     if(text==='stream: OK')finish('clean');
     else if(/^stream: [^\x00-\x1f\x7f]{1,512} FOUND$/.test(text))finish('malicious');
     else finish(null,'SCANNER_RESPONSE_INVALID');
    });
    socket.on('connect',()=>{
     // Bounded buffer and write callback backpressure prevent unbounded queues.
     const write=chunk=>new Promise((resolveWrite,rejectWrite)=>socket.write(chunk,e=>e?rejectWrite(e):resolveWrite()));
     (async()=>{
      await write(Buffer.from('zINSTREAM\0'));
      for(let offset=0;offset<content.length;offset+=65536){
       if(settled)return;
       const chunk=content.subarray(offset,Math.min(offset+65536,content.length)),length=Buffer.alloc(4);length.writeUInt32BE(chunk.length);
       await write(Buffer.concat([length,chunk]));
      }
      if(settled)return;sent=true;await write(Buffer.alloc(4));
     })().catch(()=>finish(null,'SCANNER_UNAVAILABLE'));
    });
   });}finally{content.fill(0);}
  }
 });
}
