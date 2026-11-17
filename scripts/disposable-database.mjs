/** Restrict fixture provisioning to an explicitly acknowledged local test database. */
export function disposableDatabaseUrl(env){
 const value=env.MIGRATION_DATABASE_URL||env.DATABASE_URL;
 if(!value)throw Error('MIGRATION_DATABASE_URL or DATABASE_URL is required');
 if(env.MYSCHOOL_DISPOSABLE_DATABASE!=='confirmed')throw Error('Fixture provisioning requires MYSCHOOL_DISPOSABLE_DATABASE=confirmed and a disposable local test database');
 let target;
 try{target=new URL(value);}catch{throw Error('A PostgreSQL database URL is required for fixture provisioning');}
 let database;
 try{database=decodeURIComponent(target.pathname.slice(1));}catch{throw Error('Invalid disposable database name');}
 // Explicit per-run approval for one named remote test database (exact host:port/db match).
 const namedRemote=env.MYSCHOOL_ALLOW_NAMED_TEST_DATABASE===`${target.host}/${database}`;
 if(namedRemote&&['postgres:','postgresql:'].includes(target.protocol)&&!target.search&&!target.hash)return value;
 if(!['postgres:','postgresql:'].includes(target.protocol)||!['localhost','127.0.0.1','[::1]'].includes(target.hostname)||target.search||target.hash||!/^[a-z0-9_]+$/i.test(database)||!/(^|_)(test|testing|e2e|disposable)(_|$)/i.test(database)){
  throw Error('Fixture provisioning requires a local PostgreSQL URL without query or fragment and a test, testing, e2e or disposable underscore-delimited database name');
 }
 return value;
}
