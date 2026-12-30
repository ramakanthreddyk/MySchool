import {randomUUID} from 'node:crypto';
import {chargeCommand,feeItemCommand,feeAssignmentCommand} from '../finance/fees.mjs';
import {AuthError} from '../auth/store.mjs';
import {begin,staff,may,isUuid,schoolToday} from '../phase1/kernel.mjs';

const domains={marks:['assessments','enter-results'],attendance:['attendance_sessions','mark'],balance:['fee_payments','record']};
/** Reject malformed data before storing any part of a revision. */
const invalid=()=>{throw new AuthError('VALIDATION_FAILED',422);};
/** Restrict the archive to the fields shown in the editor. */
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
/** Keep numeric precision at two decimal places. */
const amount=n=>Number.isFinite(n)&&n>=0&&n<1e10&&/^\d+(\.\d{1,2})?$/.test(String(n));
/** Check report card totals against this placement's inclusive date range. */
function validate(data,days){
 if(data.marks!==undefined){
  if(!Array.isArray(data.marks)||data.marks.length>200)invalid();
  const seen=new Set(),ids=new Set();
  for(const m of data.marks){
   if(m?.id!==undefined){
    if(!isUuid(m.id)||ids.has(m.id))invalid();
    ids.add(m.id);
   }
   if(!exact(m,m?.id===undefined?'maximum,score,subject':'id,maximum,score,subject')||typeof m.subject!=='string'||!m.subject.trim()||m.subject.length>100||/[\u0000-\u001f]/.test(m.subject)||!amount(m.score)||!amount(m.maximum)||m.maximum===0||m.score>m.maximum)invalid();
   const key=m.subject.trim().toLowerCase();
   if(seen.has(key))invalid();
   seen.add(key);
  }
 }
 const a=data.attendance,b=data.balance;
 if(a!==undefined&&a!==null&&(!exact(a,'held,present')||!Number.isInteger(a.held)||!Number.isInteger(a.present)||a.present<0||a.present>a.held||a.held<1||a.held>days))invalid();
 if(b!==undefined&&b!==null&&(!exact(b,'amount,currency')||typeof b.currency!=='string'||!/^[A-Z]{3}$/.test(b.currency)||!amount(b.amount)))invalid();
}
/** Return only editable domains. Preserve other domains on partial updates. */
export async function schoolHistory(c,who,{tenant,id,token,body,verifyRevision=null,settings,correlationId}){
 if(!isUuid(id))invalid();
 const state=await begin(c,token,tenant);
 const row=(await c.query('SELECT app.lock_enrolment_target($1,$2,$3) AS record',[token,tenant,id])).rows[0].record;
 if(row?.status!=='ended'||!row.effective_to)throw new AuthError('NOT_FOUND',404);
 staff(state,who,tenant,'enrolments','edit',row.school_id);
 const year=(await c.query(`SELECT y.label FROM app.academic_years y JOIN app.schools s ON s.tenant_id=y.tenant_id AND s.id=y.school_id
 WHERE y.tenant_id=$1 AND y.id=$2 AND s.id=$3 AND y.ends_on<(clock_timestamp() AT TIME ZONE s.calendar_timezone)::date`,[tenant,row.academic_year_id,row.school_id])).rows[0];
 if(!year)throw new AuthError('NOT_FOUND',404);
 const fields=Object.keys(domains).filter(k=>may(state,tenant,...domains[k],row.school_id));
 if(!fields.length)throw new AuthError('NOT_FOUND',404);
 let {snapshot={},revision=0,actor_id:author}=(await c.query('SELECT revision,snapshot,actor_id FROM app.school_history WHERE tenant_id=$1 AND enrolment_id=$2 ORDER BY revision DESC LIMIT 1',[tenant,id])).rows[0]||{};
 // Old revisions have no IDs. Both editors derive the same keys until the first write.
 // Keep keys separate from marks so reports and family responses stay unchanged.
 if(snapshot.marks&&!snapshot.mark_ids)snapshot.mark_ids=snapshot.marks.map((_,i)=>id.slice(0,-3)+i.toString(16).padStart(3,'0'));
 const finance=fields.includes('balance');
 const source=finance?(await c.query('SELECT CASE WHEN r.revision IS NULL THEN o.charge_id ELSE r.replacement_charge END AS charge_id FROM app.opening_charges o LEFT JOIN app.opening_corrections r USING(tenant_id,source_id) WHERE o.tenant_id=$1 AND o.source_id=$2 ORDER BY r.revision DESC LIMIT 1',[tenant,id])).rows[0]:null;
 const posting=body?.action==='carry',correcting=body?.action==='correct';
 if(correcting){
  const keys=['action','amount','charge','reason','revision'];
  if(body.paid!==undefined)keys.push('paid');
  if(body.correction_id!==undefined){
   if(!isUuid(body.correction_id))invalid();
   keys.push('correction_id');
  }
  if(!source?.charge_id||!exact(body,keys.sort().join(','))||!amount(body.amount)||body.amount>100000000||typeof body.reason!=='string'||!body.reason.trim()||body.reason.length>500)invalid();
  if(body.revision!==revision||body.charge!==source.charge_id)throw new AuthError('VERSION_MISMATCH',412);
  if(body.amount===snapshot.balance.amount)invalid();
 }
 if(posting&&(!finance||!exact(body,'action,due_on,revision,target')||!isUuid(body.target)||typeof body.due_on!=='string'))invalid();
 if(body!==undefined&&!posting&&!correcting){
  if(!exact(body,'data,revision')||!body.data||typeof body.data!=='object'||Array.isArray(body.data)||!Object.keys(body.data).length||Object.keys(body.data).some(k=>!fields.includes(k)))invalid();
  if(body.revision!==revision)throw new AuthError('VERSION_MISMATCH',412);
  validate(body.data,1+(Date.parse(row.effective_to)-Date.parse(row.effective_from))/86400000);
  if(source&&'balance' in body.data&&(body.data.balance?.amount!==snapshot.balance.amount||body.data.balance?.currency!==snapshot.balance.currency))throw new AuthError('DEPENDENT_CHANGE_REQUIRED',409);
  const data={...body.data};
  if(data.marks){
   const previous=new Map((snapshot.marks||[]).map((m,i)=>[m.subject.toLowerCase(),snapshot.mark_ids[i]]));
   const keys=data.marks.map(m=>m.id??previous.get(m.subject.toLowerCase())??randomUUID());
   if(new Set(keys).size!==keys.length)invalid();
   snapshot.mark_ids=keys;
   data.marks=data.marks.map(({subject,score,maximum})=>({subject,score,maximum}));
  }
  snapshot={...snapshot,...data};
  delete snapshot.correction_id;
  await c.query('INSERT INTO app.school_history(tenant_id,enrolment_id,revision,actor_id,snapshot) VALUES($1,$2,$3,$4,$5)',[tenant,id,++revision,who.user_id,snapshot]);
 }
 let carry=null;
 if(source){
  if(correcting)await c.query('SELECT id FROM app.student_charges WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[tenant,source.charge_id]);
  carry=await correctionState(c,state,tenant,row,source.charge_id);
  if(correcting){
   if(!carry.charge)throw new AuthError('PREREQUISITES_NOT_MET',409);
   const args={tenant,token,correlationId},old=carry.charge;
   if(body.paid!==carry.paid)throw new AuthError('VERSION_MISMATCH',412);
   if(!carry.paid&&!carry.cancelled)await chargeCommand(c,who,settings,{...args,id:old,action:'cancel',version:carry.version,key:'correct-'+old,body:{reason:body.reason}});
   // Commit the browser reference atomically with this revision and its ledger entry.
   snapshot={...snapshot,balance:{...snapshot.balance,amount:body.amount},correction_id:body.correction_id??null};
   author=who.user_id;
   await c.query('INSERT INTO app.school_history(tenant_id,enrolment_id,revision,actor_id,snapshot) VALUES($1,$2,$3,$4,$5)',[tenant,id,++revision,who.user_id,snapshot]);
   if(carry.paid){
    await c.query(`INSERT INTO app.opening_adjustments(tenant_id,source_id,revision,charge_id,actor_id,previous_amount,amount,paid,reason)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[tenant,id,revision,old,who.user_id,carry.total,body.amount,carry.paid,body.reason.trim()]);
    carry=await correctionState(c,state,tenant,row,old);
   }else{
    let replacement=null;
    if(body.amount){
     const target=await openingTarget(c,state,tenant,row,snapshot.balance,true);
     if(!target.target||target.target!==carry.enrolment)throw new AuthError('PREREQUISITES_NOT_MET',409);
     replacement=await postOpening(c,who,settings,args,row,year.label,revision,snapshot.balance,target,carry.due,true);
    }
    await c.query('INSERT INTO app.opening_corrections(tenant_id,source_id,revision,previous_charge,replacement_charge,actor_id,reason) VALUES($1,$2,$3,$4,$5,$6,$7)',[tenant,id,revision,old,replacement,who.user_id,body.reason.trim()]);
    carry=await correctionState(c,state,tenant,row,replacement);
   }
  }
 }
 else if(finance&&snapshot.balance?.amount>0){
  carry=await openingTarget(c,state,tenant,row,snapshot.balance);
  if(posting){
   if(body.revision!==revision)throw new AuthError('VERSION_MISMATCH',412);
   if(!carry.target||body.target!==carry.target||body.due_on<carry.today||body.due_on>carry.end)throw new AuthError('PREREQUISITES_NOT_MET',409);
   const posted=await postOpening(c,who,settings,{tenant,token,correlationId},row,year.label,revision,snapshot.balance,carry,body.due_on);
   carry=await correctionState(c,state,tenant,row,posted);
  }
 }else if(posting)invalid();
 const data=Object.fromEntries(fields.map(k=>[k,snapshot[k]??null]));
 if(data.marks)data.marks=data.marks.map((m,i)=>({...m,id:snapshot.mark_ids[i]}));
 const reference=finance&&author===who.user_id&&snapshot.correction_id;
 // Verify just the signed-in editor’s correction. Never substitute an old snapshot for the current form.
 let verified;
 if(finance&&body===undefined&&verifyRevision&&verifyRevision<=revision){
  const prior=(await c.query(`SELECT snapshot->>'correction_id' AS id,snapshot->'balance' AS balance
   FROM app.school_history WHERE tenant_id=$1 AND enrolment_id=$2 AND revision=$3 AND actor_id=$4`,
   [tenant,id,verifyRevision,who.user_id])).rows[0];
  if(prior?.id&&prior.balance)verified={revision:verifyRevision,id:prior.id,amount:prior.balance.amount,currency:prior.balance.currency};
 }
 return {year:year.label,revision,carry,data,...(reference?{correction_id:reference}:{}),...(verified?{verified_correction:verified}:{})};
}

/** Only an unallocated opening may be replaced. Never move a receipt onto another charge. */
async function correctionState(c,state,tenant,row,charge){
 if(!charge)return {posted:true,removed:true};
 const school=row.school_id;
 if(!may(state,tenant,'student_charges','cancel',school)||!may(state,tenant,'fee_items','create',school)||!may(state,tenant,'fee_items','retire',school)||!may(state,tenant,'fee_assignments','create',school))return {posted:true};
 const current=(await c.query(`SELECT ch.version,ch.status,ch.enrolment_id,ch.due_on::text AS due,
  ch.amount::text AS total,ch.refunded,ch.transferred,((SELECT coalesce(sum(a.amount),0) FROM app.fee_payment_allocations a JOIN app.fee_payments p ON p.tenant_id=a.tenant_id AND p.id=a.payment_id
    WHERE a.tenant_id=ch.tenant_id AND a.charge_id=ch.id AND p.status='recorded')-ch.refunded+ch.transferred)::numeric(12,2)::text AS paid
  FROM app.effective_student_charges ch WHERE ch.tenant_id=$1 AND ch.id=$2 AND ch.school_id=$3 AND ch.student_id=$4`,[tenant,charge,school,row.student_id])).rows[0];
 if(!current)return {posted:true};
 if((Number(current.refunded)>0||Number(current.transferred)<0)&&Number(current.paid)===0)return {posted:true,paid:current.paid,total:current.total};
 return {posted:true,...(Number(current.paid)>0?{paid:current.paid,total:current.total}:{}),charge,version:current.version,cancelled:current.status==='cancelled',due:current.due,enrolment:current.enrolment_id};
}

/** One closing statement per student and currency can become an onboarding charge. */
async function openingTarget(c,state,tenant,row,balance,replacing=false){
 const school=row.school_id;
 if(!may(state,tenant,'fee_assignments','create',school)||!may(state,tenant,'fee_items','create',school)||!may(state,tenant,'fee_items','retire',school)||!may(state,tenant,'student_charges','view',school))return {reason:'A finance administrator with fee setup and assignment access can carry this balance forward.'};
 if(balance.amount>100000000)return {reason:'The balance exceeds the fee limit.'};
 const params=[tenant,school,row.student_id,balance.currency];
 if(!replacing&&(await c.query('SELECT 1 FROM app.opening_charges WHERE tenant_id=$1 AND school_id=$2 AND student_id=$3 AND currency=$4',params)).rowCount)return {reason:'An opening charge already exists for this student and currency.'};
 // A later statement (including a zero balance) supersedes earlier totals.
 const later=await c.query(`SELECT 1 FROM app.enrolments e JOIN LATERAL (
  SELECT snapshot->'balance' AS balance FROM app.school_history h
  WHERE h.tenant_id=e.tenant_id AND h.enrolment_id=e.id ORDER BY revision DESC LIMIT 1
 ) latest ON true
 WHERE e.tenant_id=$1 AND e.school_id=$2 AND e.student_id=$3 AND latest.balance->>'currency'=$4
 AND e.status='ended' AND e.effective_to>$5::date LIMIT 1`,[...params,row.effective_to]);
 if(later.rowCount)return {reason:'Use the more recent closing balance for this currency.'};
 const today=await schoolToday(c,tenant,school);
 const targets=(await c.query(`SELECT e.id AS target,y.id AS year,y.label,least(y.ends_on,coalesce(e.effective_to,y.ends_on))::text AS "end"
  FROM app.enrolments e JOIN app.academic_years y ON y.tenant_id=e.tenant_id AND y.id=e.academic_year_id
  WHERE e.tenant_id=$1 AND e.school_id=$2 AND e.student_id=$3 AND e.status='active' AND e.billable
   AND y.status='active' AND $4::date BETWEEN y.starts_on AND y.ends_on
   AND $4::date BETWEEN e.effective_from AND coalesce(e.effective_to,y.ends_on) LIMIT 2`,[tenant,school,row.student_id,today])).rows;
 if(targets.length!==1)return {reason:'You need one active, billable enrolment in the current school year.'};
 // Do not turn an existing ledger balance into a second charge.
 if((await c.query(`SELECT 1 FROM app.effective_student_charges ch JOIN app.enrolments e ON e.tenant_id=ch.tenant_id AND e.id=ch.enrolment_id
  WHERE ch.tenant_id=$1 AND ch.school_id=$2 AND ch.student_id=$3 AND ch.currency=$4 AND ch.status='open'
   AND (e.academic_year_id=$5 OR ch.amount=$6 AND e.academic_year_id=$7) LIMIT 1`,[...params,row.academic_year_id,balance.amount,targets[0].year])).rowCount)return {reason:'Review existing charges for the past year or a matching current amount before carrying forward.'};
 return {...targets[0],today};
}

/** Use the ordinary audited fee workflow in one transaction. Retire the single-use item immediately. */
async function postOpening(c,who,settings,args,row,label,revision,balance,target,due,replacing=false){
 const {tenant}=args,key='opening-'+row.id+(replacing?'-'+revision:'');
 const item=await feeItemCommand(c,who,settings,{...args,key,action:'create',body:{
  school_id:row.school_id,code:(replacing?'OC'+revision.toString(36).toUpperCase()+'-':'OB-').concat(row.id.replaceAll('-','').toUpperCase()).slice(0,32),
  name:('Opening balance · '+label).slice(0,120),category:'other',currency:balance.currency,amount:balance.amount.toFixed(2)
 }});
 const assignment=await feeAssignmentCommand(c,who,settings,{...args,key,action:'create',body:{
  fee_item_id:item.id,academic_year_id:target.year,target_kind:'student',student_id:row.student_id,period_label:('Balance from '+label).slice(0,60),due_on:due
 }});
 const charge=(await c.query('SELECT id FROM app.student_charges WHERE tenant_id=$1 AND assignment_id=$2 AND enrolment_id=$3 AND student_id=$4',[tenant,assignment.id,target.target,row.student_id])).rows[0];
 if(!charge)throw new AuthError('PREREQUISITES_NOT_MET',409);
 await feeItemCommand(c,who,settings,{...args,key:key+'-retire',action:'retire',id:item.id,version:item.version,body:{reason:'Single-use opening balance assigned'}});
 if(replacing)return charge.id;
 await c.query('INSERT INTO app.opening_charges(tenant_id,school_id,student_id,currency,source_id,revision,charge_id) VALUES($1,$2,$3,$4,$5,$6,$7)',[tenant,row.school_id,row.student_id,balance.currency,row.id,revision,charge.id]);
 return charge.id;
}
