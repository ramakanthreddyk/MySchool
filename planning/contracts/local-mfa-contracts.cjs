module.exports=({api,catalogue,ui})=>{
 const object=(properties,required=Object.keys(properties))=>({type:'object',additionalProperties:false,required,properties});
 api.components.schemas.LocalMfaEmpty=object({});
 api.components.schemas.LocalMfaPassword=object({current_password:{type:'string',minLength:1,maxLength:128,writeOnly:true}});
 api.components.schemas.LocalMfaCode=object({code:{type:'string',pattern:'^[0-9]{6}$',writeOnly:true}});
 api.components.schemas.LocalMfaStatus=object({status:{enum:['not_enrolled','pending','active']}});
 api.components.schemas.LocalMfaEnroll=object({status:{const:'pending'},secret:{type:'string',minLength:32,maxLength:32,writeOnly:true},provisioning_uri:{type:'string',maxLength:300,writeOnly:true}});
 api.components.schemas.LocalMfaVerified=object({status:{const:'mfa_verified'}});
 const base=catalogue.operations.find(o=>o.id==='own_password_change');
 const specs=[['local_mfa_status','/auth/mfa/status','LocalMfaEmpty','LocalMfaStatus'],['local_mfa_enroll','/auth/mfa/enroll','LocalMfaPassword','LocalMfaEnroll'],['local_mfa_confirm','/auth/mfa/confirm','LocalMfaCode','LocalMfaVerified'],['local_mfa_verify','/auth/mfa/verify','LocalMfaCode','LocalMfaVerified']];
 const requirements=['Current password session and completed local credential; enrollment requires current-password reauthentication','TOTP seed encrypted with server key, never logged or readable through a generic table route','Thirty-second six-digit code accepts one adjacent interval; persisted monotonic counter denies replay','Persisted requester/session throttles and transactional factor/session/audit effects','MFA assurance is scoped to the current session; no role, membership or policy follows from factor enrollment'];
 for(const [id,path,request,response]of specs){
  const permission='identity.'+id,guards=['G-SESSION','G-ACTION'];
  catalogue.permissions.push({key:permission,module:'shared',action:id,roles:[],principal_types:['authenticated_self'],scope:requirements.join('; '),guard_contract:'G-SESSION'});
  catalogue.operations.push({...JSON.parse(JSON.stringify(base)),id,module:'shared',table:'local_totp_factors',method:'post',path,permission,capability:null,request,response,guards,workflow:null,retry_mode:'reauthenticate',consumers:[{id:'shared.local_identity',kind:'shared_component',route:'component://local-identity'}],rbac_relations:requirements.join('; '),implementation_prerequisites:{tables:['local_totp_factors','local_credentials','local_auth_buckets','users','sessions','platform_audit_records'],requirements},evaluation:['password reauthentication for enrollment','invalid/expired/replayed TOTP denied','current session only receives MFA','factor secret not returned after enrollment','audit failure rolls back factor/session']});
  const parameters=[{name:'Origin',in:'header',required:true,schema:{type:'string'}},{name:'X-Requested-With',in:'header',required:true,schema:{type:'string',const:'MySchool'}}],responses={};
  for(const status of ['200','401','403','405','409','422','429','503'])responses[status]={description:status==='200'?'Closed own-factor result':'Safe MFA failure',content:{'application/json':{schema:{$ref:'#/components/schemas/'+(status==='200'?response:'Error')}}}};
  api.paths[path]={post:{operationId:id,tags:['shared'],security:[{browserSession:[]}],parameters,requestBody:{required:true,content:{'application/json':{schema:{$ref:'#/components/schemas/'+request}}}},responses,'x-permission':permission,'x-guards':guards}};
 }
 ui.shared_routes.find(r=>r.id==='shared.local_identity').operations.push(...specs.map(s=>s[0]));
 for(const code of ['INVALID_CODE','NOT_ENROLLED'])if(!api.components.schemas.Error.properties.code.enum.includes(code))api.components.schemas.Error.properties.code.enum.push(code);
};
