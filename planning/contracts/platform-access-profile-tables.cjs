// Canonical private assignment table, matching published migration 0058.
module.exports=schema=>{
 const ref=(column,table)=>({columns:[column],referenced_table:table,referenced_columns:['id'],on_delete:'RESTRICT',on_update:'RESTRICT',additional_rule:null});
 schema.tables.push({name:'tenant_access_profiles',scope:'tenant',owner:'authorisation',feature:'F02',primary_key:['tenant_id'],columns:[
  {name:'tenant_id',type:'uuid',nullable:false},
  {name:'profile_key',type:'text',nullable:false},
  {name:'previous_profile_key',type:'text',nullable:true},
  {name:'assigned_by_user_id',type:'uuid',nullable:false},
  {name:'assigned_at',type:'timestamptz',nullable:false,default:'now()'},
  {name:'updated_at',type:'timestamptz',nullable:false,default:'now()'},
  {name:'version',type:'integer',nullable:false,default:1},
  {name:'command_hash',type:'bytea',nullable:false},
  {name:'request_hash',type:'bytea',nullable:false}
 ],unique:[['command_hash']],checks:['version >= 1'],history_mode:'owner_controlled',foreign_keys:[ref('tenant_id','organisations'),ref('assigned_by_user_id','users')]});
};
