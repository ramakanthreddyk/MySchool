// Private, exact-key receipts for reviewed school staff password resets.
module.exports=schema=>{
 const column=(name,type,nullable=false,extra={})=>({name,type,nullable,classification:'system_only',...extra});
 const ref=(columns,table,referenced_columns)=>({columns,referenced_table:table,referenced_columns,on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null});
 schema.tables.push({name:'school_local_password_resets',scope:'global',owner:'identity',feature:'F02',primary_key:['id'],columns:[
  column('id','uuid',false,{default:'gen_random_uuid()'}),column('created_at','timestamptz',false,{default:'now()'}),column('updated_at','timestamptz',false,{default:'now()'}),column('version','integer',false,{default:1}),
  column('tenant_id','uuid'),column('school_id','uuid'),column('issuer_membership_id','uuid'),column('target_membership_id','uuid'),column('credential_id','uuid'),column('credential_version','integer'),column('command_hash','bytea'),column('request_hash','bytea')
 ],unique:[['command_hash']],checks:['version >= 1','credential_version >= 1'],history_mode:'owner_controlled',foreign_keys:[ref(['tenant_id'],'organisations',['id']),ref(['tenant_id','school_id'],'schools',['tenant_id','id']),ref(['tenant_id','issuer_membership_id'],'tenant_memberships',['tenant_id','id']),ref(['tenant_id','target_membership_id'],'tenant_memberships',['tenant_id','id']),ref(['credential_id'],'local_credentials',['id'])]});
};
