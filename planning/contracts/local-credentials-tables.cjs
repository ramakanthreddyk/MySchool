// Global identity persistence. None of these records has a generic school DTO.
module.exports=schema=>{
 const column=(name,type,nullable=false,extra={})=>({name,type,nullable,classification:'system_only',...extra});
 const common=()=>[column('id','uuid',false,{default:'gen_random_uuid()'}),column('created_at','timestamptz',false,{default:'now()'}),column('updated_at','timestamptz',false,{default:'now()'}),column('version','integer',false,{default:1})];
 const ref=(name,table)=>({columns:[name],referenced_table:table,referenced_columns:['id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null});
 const add=(name,columns,unique,foreign_keys=[])=>schema.tables.push({name,scope:'global',owner:'identity',feature:'F02',primary_key:['id'],columns:[...common(),...columns],unique,checks:['version >= 1'],history_mode:'owner_controlled',foreign_keys});
 add('local_credentials',[column('user_id','uuid'),column('username','varchar(64)'),column('salt','bytea'),column('verifier','bytea'),column('must_change','boolean'),column('expires_at','timestamptz',true),column('disabled_at','timestamptz',true)],[['user_id'],['username']],[ref('user_id','users')]);
 add('local_auth_buckets',[column('key_hash','bytea'),column('attempts','integer'),column('window_started','timestamptz'),column('expires_at','timestamptz')],[['key_hash']]);
 add('local_password_changes',[column('token_hash','bytea'),column('credential_id','uuid'),column('credential_version','integer'),column('security_version','integer'),column('expires_at','timestamptz'),column('consumed_at','timestamptz',true)],[['token_hash']],[ref('credential_id','local_credentials')]);
 add('local_auth_bootstrap',[column('user_id','uuid'),column('singleton','boolean',false,{default:true})],[['singleton']],[ref('user_id','users')]);
};
