/** Reject a runtime role that is, or belongs to, a privileged or app-owner role. */
export async function requireRestrictedRole(client,role){
 if(typeof role!=='string'||!role||Buffer.byteLength(role,'utf8')>63)throw Error('Invalid runtime role');
 const result=await client.query(`SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1) AS present,
  EXISTS(SELECT 1 FROM pg_roles r WHERE (r.rolname=$1 OR pg_has_role($1::text,r.oid,'MEMBER')) AND
   (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR
    r.rolname IN ('pg_read_all_data','pg_write_all_data','pg_read_server_files','pg_write_server_files','pg_execute_server_program'))) AS privileged,
  EXISTS(SELECT 1 FROM pg_tables t JOIN pg_roles r ON r.rolname=t.tableowner
   WHERE t.schemaname='app' AND (r.rolname=$1 OR pg_has_role($1::text,r.oid,'MEMBER'))) AS owns_domain`,[role]);
 const state=result.rows[0];
 if(!state?.present||state.privileged||state.owns_domain)throw Error('Runtime role or its memberships are unsafe');
}
