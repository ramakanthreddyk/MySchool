module.exports=({api,catalogue,ui})=>{
 const object=(properties,required=Object.keys(properties))=>({type:'object',additionalProperties:false,required,properties});
 const secret={type:'string',minLength:1,maxLength:128,writeOnly:true};
 api.components.schemas.LocalLoginInput=object({username:{type:'string',minLength:3,maxLength:64},password:secret});
 api.components.schemas.LocalPasswordChangeInput=object({new_password:{...secret,minLength:15}});
 api.components.schemas.LocalOwnPasswordInput=object({current_password:secret,new_password:{...secret,minLength:15}});
 api.components.schemas.LocalAuthResult=object({status:{type:'string',enum:['signed_in','password_change_required']}});
 api.components.schemas.AuthStatus=object({enabled:{type:'boolean'},local_enabled:{type:'boolean'},oidc_enabled:{type:'boolean'}});
 const base=catalogue.operations.find(o=>o.id==='me');
 const specs=[['auth_status','get','/auth/status',null,'AuthStatus','public_auth_status'],['local_password_login','post','/auth/password/login','LocalLoginInput','LocalAuthResult','password_login'],['local_password_change','post','/auth/password/change','LocalPasswordChangeInput','LocalAuthResult','password_change_challenge'],['own_password_change','post','/api/v1/me/password','LocalOwnPasswordInput','LocalAuthResult','authenticated_self']];
 for(const [id,method,path,request,response,principal]of specs){
  const permission='identity.'+id,guards=id==='own_password_change'?['G-SESSION','G-ACTION']:['G-ACTION'];
  const requirements=['Local credential owner only; no membership, role, capability, account linking or policy assignment','One-way scrypt verifier only, bounded password work and persisted requester/identifier throttling','Temporary credentials yield a one-use short-lived HttpOnly replacement challenge and no school session','Password replacement revokes prior sessions and atomically commits verifier/security version/session/audit','OIDC remains independently configurable; local sessions are basic assurance and cannot bypass MFA/strong gates'];
  catalogue.permissions.push({key:permission,module:'shared',action:id,roles:[],principal_types:[principal],scope:requirements.join('; '),guard_contract:'G-ACTION'});
  catalogue.operations.push({...JSON.parse(JSON.stringify(base)),id,module:'shared',table:null,method,path,permission,capability:null,request,response,guards,workflow:null,retry_mode:method==='get'?'read':'reauthenticate',consumers:[{id:'shared.local_identity',kind:'shared_component',route:'component://local-identity'}],rbac_relations:requirements.join('; '),implementation_prerequisites:{tables:['local_credentials','local_auth_buckets','local_password_changes','users','sessions','platform_audit_records'],requirements},evaluation:['temporary login then required change','invalid and expired credentials','requester/identifier throttling','wrong origin','old session invalidation','OIDC coexistence','same user current memberships']});
  const parameters=method==='post'?[{name:'Origin',in:'header',required:true,schema:{type:'string'}},{name:'X-Requested-With',in:'header',required:true,schema:{type:'string',const:'MySchool'}}]:[];
  const responses={};for(const status of ['200','401','403','405','422','429','503'])responses[status]={description:status==='200'?'Closed identity result; secrets only in HttpOnly cookies':'Safe authentication failure',content:{'application/json':{schema:{$ref:'#/components/schemas/'+(status==='200'?response:'Error')}}}};
  api.paths[path]={[method]:{operationId:id,tags:['shared'],security:id==='own_password_change'?[{browserSession:[]}]:[],parameters,responses,'x-permission':permission,'x-guards':guards,...(request?{requestBody:{required:true,content:{'application/json':{schema:{$ref:'#/components/schemas/'+request}}}}}:{})}};
 }
 ui.shared_routes.push({id:'shared.local_identity',route:'component://local-identity',kind:'shared_component',operations:specs.map(s=>s[0]),guards:['G-ACTION']});
 for(const code of ['INVALID_CREDENTIALS','WEAK_PASSWORD','PASSWORD_UNCHANGED','RATE_LIMITED'])if(!api.components.schemas.Error.properties.code.enum.includes(code))api.components.schemas.Error.properties.code.enum.push(code);
};
