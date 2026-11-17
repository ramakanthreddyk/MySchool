// Private identity factor. No tenant authority or role follows from enrollment.
module.exports=schema=>{
 const column=(name,type,nullable=false,extra={})=>({name,type,nullable,classification:'system_only',...extra});
 schema.tables.push({name:'local_totp_factors',scope:'global',owner:'identity',feature:'F02',primary_key:['id'],columns:[
  column('id','uuid',false,{default:'gen_random_uuid()'}),column('created_at','timestamptz',false,{default:'now()'}),column('updated_at','timestamptz',false,{default:'now()'}),column('version','integer',false,{default:1}),
  column('user_id','uuid'),column('secret_ciphertext','bytea'),column('status','text',false,{enum:['pending','active']}),column('pending_expires_at','timestamptz',true),column('last_counter','bigint',true)
 ],unique:[['user_id']],checks:['version >= 1'],history_mode:'owner_controlled',foreign_keys:[{columns:['user_id'],referenced_table:'users',referenced_columns:['id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null}]});
};
