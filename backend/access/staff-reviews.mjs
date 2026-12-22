import {AuthError} from '../auth/store.mjs';
import {passwordOnly} from '../auth/staging-mode.mjs';
import {readBindings} from './context.mjs';
import {authorize} from './policy.mjs';
import {employeeCan} from './employees.mjs';
import {employeeSchoolRole,employeeRoleDigest} from './school-role-selection.mjs';
import {setupHistory} from '../setup/service.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Use current scoped permissions for each read, decision and replay. */
async function authority(c,{tenant,school,token}){
 const actor=(await c.query('SELECT app.lock_setup_authority($1,$2) a',[token,tenant])).rows[0].a;
 const schoolRow=(await c.query("SELECT name FROM app.schools WHERE tenant_id=$1 AND id=$2 AND status='active' FOR SHARE",[tenant,school])).rows[0];
 if(!schoolRow||actor.organisation_status!=='active')throw new AuthError('NOT_FOUND',404);
 const bindings=await readBindings(c,tenant,actor.membership_id,{current:true});
 const request=employeeCan({who:actor,bindings},tenant,school,'create');
 const review=authorize(bindings,{permission:'policy_versions.approve',resource:{tenant_id:tenant,school_id:school},relationship:true,workflow:true,policy:true,operationReady:true});
 if(!request&&!review)throw new AuthError('NOT_FOUND',404);
 return {actor,request,review};
}

/** Pin all role permissions, even when a name or version alone would not reveal drift. */
async function choices(c,{tenant,school},member){
 const rows=(await c.query(`SELECT r.id,r.name,r.version,r.template_key,r.permission_ceiling,
  jsonb_object_agg(p.key,rp.effect) effects FROM app.roles r
  JOIN app.role_permissions rp ON rp.tenant_id=r.tenant_id AND rp.role_id=r.id
  JOIN app.permissions p ON p.id=rp.permission_id
  WHERE r.tenant_id=$1 AND r.status='active' AND app.employee_can_delegate_role($1,$2,$3,r.id)
  GROUP BY r.id,r.tenant_id ORDER BY r.name,r.id`,[tenant,school,member])).rows;
 return rows.filter(employeeSchoolRole).map(r=>({id:r.id,label:r.name,version:r.version,digest:employeeRoleDigest(r),
  permissions:Object.keys(r.effects).filter(k=>r.effects[k]==='allow').sort()}));
}
/** Only one school binding may be replaced. Shared policies need their own review. */
async function active(c,{tenant,school}){
 const rows=(await c.query(`SELECT p.id,p.rules,b.membership_id,sc.kind FROM app.policy_bindings b
 JOIN app.policy_versions p ON p.tenant_id=b.tenant_id AND p.id=b.policy_version_id
 JOIN app.scope_bindings sc ON sc.tenant_id=b.tenant_id AND sc.id=b.scope_id
 WHERE b.tenant_id=$1 AND p.key='access.employee_roles' AND p.status='effective'
 AND (sc.kind='organisation' OR sc.school_id=$2) AND (b.effective_to IS NULL OR b.effective_to>now())`,[tenant,school])).rows;
 if(!rows.length)return null;
 if(rows.length!==1||rows[0].kind!=='school'||rows[0].membership_id)throw new AuthError('SHARED_POLICY',409);
 const {id,rules}=rows[0],entries=rules.entries;
 const profile=JSON.parse(entries.find(e=>e.key==='selected_option').text);
 return {id,review_on:entries.find(e=>e.key==='review_on').date,members:profile.membership_ids,roles:profile.roles.map(r=>r.id)};
}
/** A reviewer only sees submitted staff, never the whole candidate directory. */
export async function staffReviewRead(c,args){
 const {actor,request,review}=await authority(c,args),{tenant,school,token}=args;
 const rows=(await c.query(`SELECT id,requested_by,status,proposal,reason,decision_note,created_at,decided_at FROM app.staff_reviews
 WHERE tenant_id=$1 AND school_id=$2 ORDER BY (status='pending') DESC,created_at DESC LIMIT 10`,[tenant,school])).rows;
 const current=await active(c,args);
 return {request,review,current:request?current:current&&{review_on:current.review_on},
  members:request?(await c.query('SELECT app.staff_review_options($1,$2,$3) members',[token,tenant,school])).rows[0].members:[],
  roles:request?await choices(c,args,actor.membership_id):[],
  items:rows.map(({requested_by,...r})=>({...r,mine:requested_by===actor.membership_id,
   can_decide:review&&requested_by!==actor.membership_id&&!r.proposal.members.some(m=>m.id===actor.membership_id)}))};
}
/** Reject forged, stale or duplicate selections before freezing the submitted snapshot. */
function selected(options,ids){
 if(!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(id=>!uuid.test(id))||new Set(ids).size!==ids.length)throw new AuthError('VALIDATION_FAILED',422);
 const result=options.filter(o=>ids.includes(o.id));
 if(result.length!==ids.length)throw new AuthError('VERSION_MISMATCH',412);
 return result;
}
/** Serialize school changes, preserve the original proposal and audit only successful transitions. */
export async function staffReviewWrite(c,who,settings,args){
 const {token,tenant,school,body,key,correlationId}=args;
 if(!body||typeof body.note!=='string'||!body.note.trim()||body.note.length>500||/[\u0000-\u001f]/.test(body.note)||!uuid.test(key))throw new AuthError('VALIDATION_FAILED',422);
 const {actor,request,review}=await authority(c,args);
 if(!passwordOnly(settings)&&!['mfa','strong'].includes(actor.auth_level))throw new AuthError('FORBIDDEN',403);
 const submit=body.action==='submit',id=submit?key:body.id,action=body.action;
 const invalid=()=>{throw new AuthError('VALIDATION_FAILED',422);};
 if(!uuid.test(id)||!['submit','approved','rejected','withdrawn'].includes(action))invalid();
 const old=(await c.query('SELECT * FROM app.staff_reviews WHERE tenant_id=$1 AND school_id=$2 AND id=$3',[tenant,school,id])).rows[0];
 if(submit){
  if(!request)throw new AuthError('FORBIDDEN',403);
  if(Object.keys(body).sort().join()!=='action,members,note,prior,roles')invalid();
  if(old){
   if(old.requested_by!==actor.membership_id||old.reason!==body.note.trim()||old.prior_policy!==body.prior||
    ['members','roles'].some(k=>JSON.stringify(old.proposal[k].map(o=>o.id))!==JSON.stringify(body[k])))throw new AuthError('CONFLICT',409);
   return {id};
  }
  const data=await staffReviewRead(c,args);
  if((data.current?.id??null)!==body.prior)throw new AuthError('VERSION_MISMATCH',412);
  const proposal={members:selected(data.members,body.members),roles:selected(data.roles,body.roles)};
  await c.query('INSERT INTO app.staff_reviews(tenant_id,school_id,id,requested_by,proposal,reason,prior_policy) VALUES($1,$2,$3,$4,$5,$6,$7)',[tenant,school,id,actor.membership_id,proposal,body.note.trim(),body.prior]);
 }else{
  if(Object.keys(body).sort().join()!=='action,id,note')invalid();
  if(!old)throw new AuthError('NOT_FOUND',404);
  const mine=old.requested_by===actor.membership_id;
  if(action==='withdrawn'?(!request||!mine):(!review||mine||old.proposal.members.some(m=>m.id===actor.membership_id)))throw new AuthError('FORBIDDEN',403);
  if(old.status!=='pending'){
   if(old.status===action&&old.decided_by===actor.membership_id&&old.decision_note===body.note.trim())return {id};
   throw new AuthError('VERSION_MISMATCH',412);
  }
  if(action==='approved'){
   const bindings=await readBindings(c,tenant,old.requested_by,{current:true});
   // Recheck the original requester's role authority without synthesizing a session.
   const scope={permission:'role_bindings.create',fieldPermission:'role_bindings.view',resource:{tenant_id:tenant,school_id:school},relationship:true,workflow:true,policy:true,operationReady:true};
   if(!authorize(bindings,scope)||!authorize(bindings.filter(b=>['owner','security_admin'].includes(b.template_key)),scope))throw new AuthError('VERSION_MISMATCH',412);
   const roles=await choices(c,args,old.requested_by);
   if(old.proposal.roles.some(r=>!roles.some(x=>x.id===r.id&&x.label===r.label&&x.digest===r.digest)))throw new AuthError('VERSION_MISMATCH',412);
  }
  await c.query('SELECT app.decide_staff_review($1,$2,$3,$4,$5,$6)',[token,tenant,school,id,action,body.note.trim()]);
 }
 await setupHistory(c,settings,{tenant,user:who.user_id,table:'staff_reviews',action,row:{id,version:submit?1:2},before:submit?0:1,fields:['staff_policy'],correlationId,resource:{tenant_id:tenant,school_id:school},descriptor:{module:'F01',owner:'authorisation'},auditOnly:true});
 return {id};
}
