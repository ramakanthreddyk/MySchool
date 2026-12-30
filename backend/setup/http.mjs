import {schoolHistory} from '../registry/school-history.mjs';
import {enrolmentBatches} from '../registry/enrolment-batches.mjs';
import {AuthError} from '../auth/store.mjs';
import {cookieName,readCookie} from '../auth/cookies.mjs';
import {expectedVersion} from './input.mjs';
import {setupRead,setupWrite,setupQuery,setupError} from './service.mjs';
import {activate} from './activation.mjs';
import {setSchoolStatus} from './school-status.mjs';
import {sendSchoolNotice} from './school-notices.mjs';
import {enrolmentInput,enrolmentCommand,enrolmentPlacementOptions} from '../registry/enrolments.mjs';
import {rolloverApply,rolloverPreview,rolloverRead} from '../registry/rollover.mjs';
import {guardianRead,guardianQuery} from '../registry/guardians.mjs';
const paths={schools:'schools',campuses:'campuses','accounting-entities':'accounting_entities','academic-years':'academic_years',terms:'terms','campus-accounting-assignments':'campus_accounting_assignments',students:'students',guardians:'guardians','guardian-links':'guardian_links',enrolments:'enrolments',programmes:'programmes',grades:'grades',sections:'sections',subjects:'subjects'};
export function setupHttp({store,settings}){
 return async(req,res,url,headers,send)=>{
  const archive=/^\/api\/v1\/tenants\/([^/]+)\/enrolments\/([^/]+)\/history$/.exec(url.pathname);
  if(archive){
   try{
    const [,tenant,id]=archive,token=readCookie(req.headers.cookie,cookieName(settings,'session'));
    if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);
    const write=req.method==='POST';
    if(!write&&req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);
    const verifyRevision=url.searchParams.get('verifyRevision');
    if(url.search&&(write||url.searchParams.size!==1||!verifyRevision||!/^[1-9]\d{0,9}$/.test(verifyRevision)||Number(verifyRevision)>2147483647))throw new AuthError('VALIDATION_FAILED',422);
    let body;
    if(write){
     if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);
     if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
     const chunks=[];let length=0;
     for await(const chunk of req){length+=chunk.length;if(length>262144)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
     try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
    }

    send(200,await store.withActor(token,(c,who)=>schoolHistory(c,who,{tenant,id,token,body,verifyRevision:verifyRevision?Number(verifyRevision):null,settings,correlationId:headers['X-Correlation-ID']}),{serializable:true}));
   }catch(error){const safe=setupError(error);send(safe.status,{code:safe.code,message:'School history unavailable.',correlation_id:headers['X-Correlation-ID']});}
   return true;
  }
  const batch=/^\/api\/v1\/tenants\/([^/]+)\/schools\/([^/]+)\/enrolment-batches(?:\/([^/]+))?$/.exec(url.pathname);
  if(batch){
   try{
    const [,tenant,school,id=null]=batch,token=readCookie(req.headers.cookie,cookieName(settings,'session'));
    if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);
    const write=req.method==='POST',keys=[...url.searchParams.keys()];
    const submit=id==='submit',check=id==='check'||submit;
    if(check&&!write||!check&&req.method!=='GET'&&(!write||id))throw new AuthError('METHOD_NOT_ALLOWED',405);
    if(keys.length&&(write||id||keys.some(k=>!['offset','limit','kind'].includes(k)||url.searchParams.getAll(k).length!==1||
     (k==='kind'?!['import','place','approve','apply'].includes(url.searchParams.get(k)):!/^\d+$/.test(url.searchParams.get(k))))))throw new AuthError('VALIDATION_FAILED',422);
    let body;
    if(write){
     if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);
     if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
     const chunks=[];let length=0;
     for await(const chunk of req){length+=chunk.length;if(length>262144)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
     try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
    }
    const args={token,tenant,school,id:check?null:id,check,offset:Number(url.searchParams.get('offset')),limit:Number(url.searchParams.get('limit')??10),kind:url.searchParams.get('kind'),body};
    if(submit){
     const input=enrolmentInput({reason:body?.reason});
     const actor=await store.withActor(token,(c,who)=>enrolmentBatches(c,who,{...args,check:false,submit:true}),{serializable:true});
     const results=[];
     // Never share a transaction or race for the last seat. An interrupted chunk replays the same keys.
     for(const {id:placement,index,version} of body.items){
      if(res.destroyed)return true;
      try{
       await store.withActor(token,async(c,who)=>{
        if(actor!==who.user_id)throw new AuthError('NOT_FOUND',404);
        await enrolmentCommand(c,who,settings,{token,tenant,school,id:placement,version,action:'approve',body:input,
         key:body.id+':placement:'+(index+1),correlationId:headers['X-Correlation-ID']});
       },{serializable:true});
       results.push({index,status:200,code:'APPROVED'});
      }catch(error){
       const safe=setupError(error);
       if(![400,409,412,422].includes(safe.status)||safe.code==='RETRY_REQUIRED')throw error;
       results.push({index,status:safe.status,code:safe.code});
      }
     }
     send(200,{results});return true;
    }
    send(write&&!check?201:200,await store.withActor(token,(c,who)=>enrolmentBatches(c,who,args),{serializable:true}));
   }catch(error){const safe=setupError(error);send(safe.status,{code:safe.code,message:'Batch history unavailable.',correlation_id:headers['X-Correlation-ID']});}
   return true;
  }
  const rollover=/^\/api\/v1\/tenants\/([^/]+)\/schools\/([^/]+)\/rollovers(?:\/(preview|commands\/apply|[0-9a-f-]+))?$/.exec(url.pathname);
  if(rollover){
   try{
    const [,tenant,school,tail]=rollover,token=readCookie(req.headers.cookie,cookieName(settings,'session'));
    if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);
    if([...url.searchParams.keys()].length)throw new AuthError('VALIDATION_FAILED',422);
    if(req.method==='GET'&&tail!=='preview'&&tail!=='commands/apply'){send(200,await store.withActor(token,(c,who)=>rolloverRead(c,who,{token,tenant,school,id:tail||null}),{serializable:true}));return true;}
    if(req.method!=='POST'||!['preview','commands/apply'].includes(tail))throw new AuthError('METHOD_NOT_ALLOWED',405);
    if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
    const chunks=[];let length=0;for await(const chunk of req){length+=chunk.length;if(length>1048576)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
    let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
    const args={token,tenant,school,body,key:req.headers['idempotency-key'],correlationId:headers['X-Correlation-ID']};
    const data=await store.withActor(token,(c,who)=>tail==='preview'?rolloverPreview(c,who,args):rolloverApply(c,who,settings,args),{serializable:true});
    send(tail==='preview'?200:201,data);
   }catch(error){const safe=setupError(error);send(safe.status,{code:safe.code,message:safe.code==='VERSION_MISMATCH'?'The roster or year setup changed. Preview again.':safe.code==='PREREQUISITES_NOT_MET'?'Resolve the rollover preview issues before applying.':'The year rollover request could not be completed.',correlation_id:headers['X-Correlation-ID']});}
   return true;
  }
  const notice=/^\/api\/v1\/tenants\/([^/]+)\/schools\/([^/]+)\/student-notices$/.exec(url.pathname);
  if(notice){
   try{
    const token=readCookie(req.headers.cookie,cookieName(settings,'session'));
    if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);
    if(req.method!=='POST')throw new AuthError('METHOD_NOT_ALLOWED',405);
    if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);
    if([...url.searchParams.keys()].length||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
    const chunks=[];let length=0;for await(const chunk of req){length+=chunk.length;if(length>32768)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
    let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
    send(201,await store.withActor(token,(c,who)=>sendSchoolNotice(c,who,settings,{token,tenant:notice[1],school:notice[2],body,key:req.headers['idempotency-key'],correlationId:headers['X-Correlation-ID']}),{serializable:true}));
   }catch(error){const safe=setupError(error);send(safe.status,{code:safe.code,message:'The notice could not be sent.',correlation_id:headers['X-Correlation-ID']});}
   return true;
  }
  const child=/^\/api\/v1\/tenants\/([^/]+)\/guardians\/([^/]+)\/children\/guardian-contacts$/.exec(url.pathname);
  const match=/^\/api\/v1\/tenants\/([^/]+)\/(schools|campuses|accounting-entities|academic-years|terms|campus-accounting-assignments|students|guardians|guardian-links|enrolments|programmes|grades|sections|subjects)(?:\/(?!commands\/)([^/]+))?(?:\/commands\/(activate|approve|apply|end|status))?$/.exec(url.pathname);if(!match&&!child)return false;
  try{
   if(child){const token=readCookie(req.headers.cookie,cookieName(settings,'session'));if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);if(req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);send(200,await store.withActor(token,(c,who)=>guardianRead(c,who,{token,tenant:child[1],id:child[2],contacts:true,query:guardianQuery(child[1],url.searchParams,{contacts:true})}),{serializable:true}));return true;}
   const [,tenant,segment,id,command]=match,table=paths[segment],token=readCookie(req.headers.cookie,cookieName(settings,'session'));
   if(!token||req.headers.authorization)throw new AuthError('UNAUTHENTICATED',401);
   if(table==='enrolments'&&id==='placement-options'&&!command){
    if(req.method!=='GET')throw new AuthError('METHOD_NOT_ALLOWED',405);
    send(200,await store.withActor(token,(c,who)=>enrolmentPlacementOptions(c,who,{token,tenant,query:url.searchParams}),{serializable:true}));return true;
   }
   if(req.method==='GET'&&!command){
    if(id&&[...url.searchParams.keys()].length)throw new AuthError('VALIDATION_FAILED',422);
    const data=await store.withActor(token,(c,who)=>setupRead(c,who,{token,tenant,table,id,query:id?null:setupQuery(table,tenant,url.searchParams)}),{serializable:true});
    if(id)headers.ETag='"'+data.version+'"';send(200,data);return true;
   }
   if(!(!id&&!command&&req.method==='POST'||id&&!command&&req.method==='PATCH'||command&&id&&table==='enrolments'&&command!=='activate'&&req.method==='POST'||id&&command&&command==='activate'&&['schools','academic_years'].includes(table)&&req.method==='POST'||id&&command==='status'&&table==='schools'&&req.method==='POST'))throw new AuthError('METHOD_NOT_ALLOWED',405);
   if(req.headers.origin!==settings.webOrigin||req.headers['x-requested-with']!=='MySchool')throw new AuthError('FORBIDDEN',403);
   if([...url.searchParams.keys()].length||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new AuthError('VALIDATION_FAILED',422);
   const version=id?expectedVersion(req.headers['if-match']):undefined;
   if(!id&&req.headers['if-match']!==undefined)throw new AuthError('VALIDATION_FAILED',422);
   // Twenty canonical 4,000-code-point contacts can exceed the metadata budget.
   const maxBody=table==='guardians'?393216:32768;
   const chunks=[];let length=0;for await(const chunk of req){length+=chunk.length;if(length>maxBody)throw new AuthError('VALIDATION_FAILED',422);chunks.push(chunk);}
   let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new AuthError('VALIDATION_FAILED',422);}
   if(command){const result=await store.withActor(token,(c,who)=>command==='status'?setSchoolStatus(c,who,settings,{token,tenant,school:id,body,version,correlationId:headers['X-Correlation-ID']}):command==='activate'?activate(c,who,settings,{token,tenant,table,id,body,key:req.headers['idempotency-key'],version,correlationId:headers['X-Correlation-ID']}):enrolmentCommand(c,who,settings,{token,tenant,id,action:command,body,key:req.headers['idempotency-key'],version,correlationId:headers['X-Correlation-ID']}),{serializable:true});const record=result.record||result;headers.ETag='"'+record.version+'"';if(result.jobId){headers['X-Job-ID']=result.jobId;headers['Access-Control-Expose-Headers']='ETag, X-Correlation-ID, X-Job-ID';}send(200,record);return true;}
   const data=await store.withActor(token,(c,who)=>setupWrite(c,who,settings,{token,tenant,table,action:id?'edit':'create',id,body,key:req.headers['idempotency-key'],version,correlationId:headers['X-Correlation-ID']}),{serializable:true});
   headers.ETag='"'+data.version+'"';send(id?200:201,data);
  }catch(error){const safe=setupError(error);send(safe.status,{code:safe.code,message:safe.code==='VERSION_MISMATCH'?'This record changed. Reload it before saving.':safe.code==='CAPACITY_EXCEEDED'?'The configured capacity has been reached.':safe.code==='DEPENDENT_CHANGE_REQUIRED'?'This change needs a separate reviewed dependency migration.':url.pathname.includes('/students')?'The student request could not be completed.':'The setup request could not be completed.',correlation_id:headers['X-Correlation-ID']});}
  return true;
 };
}
