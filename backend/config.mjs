export function url(value,name,protocols){
 if(!value)throw Error(name+' is required');let parsed;try{parsed=new URL(value);}catch{throw Error(name+' is invalid');}
 if(!protocols.includes(parsed.protocol))throw Error(name+' has unsupported protocol');
 return value;
}
export function port(value,fallback){const n=Number(value??fallback);if(!Number.isInteger(n)||n<1||n>65535)throw Error('Invalid port');return n;}
// Certificate verification is secure by default.  Managed development
// databases with a documented self-signed chain need an explicit local/server
// opt-in; never infer this from a hostname or connection-string query.
export function postgresConnectionOptions(connectionString,env=process.env){
 if(env.DATABASE_TLS_REJECT_UNAUTHORIZED===undefined||env.DATABASE_TLS_REJECT_UNAUTHORIZED==='true')return{connectionString};
 if(env.DATABASE_TLS_REJECT_UNAUTHORIZED==='false')return{connectionString,ssl:{rejectUnauthorized:false}};
 throw Error('DATABASE_TLS_REJECT_UNAUTHORIZED must be true or false');
}
export function config(env=process.env){return{databaseUrl:url(env.DATABASE_URL,'DATABASE_URL',['postgresql:','postgres:']),port:port(env.PORT,3000),host:env.HOST||'127.0.0.1',webOrigin:new URL(url(env.WEB_ORIGIN||'http://localhost:5173','WEB_ORIGIN',['http:','https:'])).origin};}

/** Require explicit TEST configuration; production cannot enable this policy. */
export function testParentConfirmationEnabled(env=process.env){
 return env.NODE_ENV==='test'&&env.MYSCHOOL_TEST_PARENT_CONFIRMATION==='1'&&
  /^[0-9a-f-]{36}$/.test(env.MYSCHOOL_TEST_PARENT_LINK_ID||'')&&
  !!env.TEST_USERNAME_ORGADMIN&&!!env.TEST_USERNAME_PARENT;
}

/** Scope SQL exceptions to one configured relationship for this transaction only. */
export async function testParentContext(c){
 if(!testParentConfirmationEnabled())return;
 await c.query("SELECT set_config('app.test_parent_confirmation','1',true),set_config('app.test_parent_link_id',$1,true)",[process.env.MYSCHOOL_TEST_PARENT_LINK_ID]);
}


