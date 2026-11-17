import pg from 'pg';
import {createInterface} from 'node:readline/promises';
import {hidden} from './hidden-input.mjs';
import {configureLocalAuth} from './local-auth-config.mjs';
import {postgresConnectionOptions} from '../backend/config.mjs';
import {migrate} from '../database/migrate.mjs';
import {provisionLocalCredential} from '../backend/auth/local-provision.mjs';
import {testAccount,testAccountRoles} from './test-accounts.mjs';
let c;
try{
 const args=process.argv.slice(2),testRole=args[0]==='--test-user'&&args.length===2?args[1]:null;
 let userId=args[0]==='--user-id'&&args.length>=2?args[1]:null;
 const preserveExistingLogin=args.length===3&&args[2]==='--preserve-existing-login';
 if(args.length&&!(testRole&&testAccountRoles.includes(testRole))&&(!userId||args.length!==(preserveExistingLogin?3:2)))throw Error('Usage: npm run auth:setup -- --test-user <platform|orgadmin|staff|parent>, or --user-id existing-user-uuid [--preserve-existing-login]');
 let login,displayName,temporaryPassword,test;
 if(testRole){test=testAccount(process.env,testRole);temporaryPassword=test.temporaryPassword;displayName='Existing test account';}
 else{
  if(!process.stdin.isTTY)throw Error('Run npm run auth:setup in an interactive terminal');
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try{if(!preserveExistingLogin)login=await rl.question('Username or numeric phone ID: ');displayName=userId?'Existing account':await rl.question('Display name: ');}finally{rl.close();}
  temporaryPassword=await hidden('Temporary password (15–128 characters, hidden): ');let confirmation=await hidden('Repeat temporary password (hidden): ');
  if(temporaryPassword!==confirmation)throw Error('Passwords do not match');confirmation='';
 }
 const settings=configureLocalAuth();
 if(!process.env.MIGRATION_DATABASE_URL)throw Error('Trusted MIGRATION_DATABASE_URL is required');
 c=new pg.Client({...postgresConnectionOptions(process.env.MIGRATION_DATABASE_URL),connectionTimeoutMillis:10000});await c.connect();await migrate(c);
 if(test){userId=(await c.query('SELECT user_id FROM app.local_credentials WHERE username=$1',[test.login])).rows[0]?.user_id;if(!userId)throw Error('Configured test account does not exist. No account was created.');}
 await provisionLocalCredential(c,settings,{userId,login,displayName,temporaryPassword,preserveExistingLogin:preserveExistingLogin||!!test});temporaryPassword='';if(test)test.temporaryPassword='';
 console.log('Temporary sign-in created. It expires in 24 hours and requires replacement at first use. Restart the backend if configuration changed. School memberships and roles still require their existing owners.');
}catch(error){
 const safe=['Usage:','Run npm','Use an interactive','Passwords do not match','Cancelled','Configure valid TEST_','Configured test account'];
 console.error(safe.some(prefix=>error.message.startsWith(prefix))?error.message:'Account setup did not complete. Check the trusted database configuration, account state and password requirements. Credentials are not logged.');process.exitCode=1;
}finally{if(c)await c.end();}
