// Global F02 account-issue receipt. It contains no password or school authority.
module.exports=schema=>{
 const column=(name,type,nullable=false,extra={})=>({name,type,nullable,classification:'system_only',...extra});
 const ref=(name,table)=>({columns:[name],referenced_table:table,referenced_columns:['id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null});
 schema.tables.push({name:'platform_local_account_issues',scope:'global',owner:'identity',feature:'F02',primary_key:['id'],columns:[
  column('id','uuid',false,{default:'gen_random_uuid()'}),column('created_at','timestamptz',false,{default:'now()'}),column('updated_at','timestamptz',false,{default:'now()'}),column('version','integer',false,{default:1}),
  column('operator_user_id','uuid'),column('user_id','uuid'),column('command_hash','bytea'),column('request_hash','bytea')
 ],unique:[['command_hash'],['user_id']],checks:['version >= 1'],history_mode:'owner_controlled',foreign_keys:[ref('operator_user_id','users'),ref('user_id','users')]});
};
