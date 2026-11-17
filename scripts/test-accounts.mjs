import {username,password} from '../backend/auth/passwords.mjs';

export const testAccountRoles=Object.freeze(['platform','orgadmin','staff','parent']);

/** Resolve test accounts from the canonical environment without exposing or inventing credentials. */
export function testAccount(env,role='platform'){
 if(!testAccountRoles.includes(role))throw Error('Test role must be platform, orgadmin, staff or parent.');
 const suffix=role==='platform'?'':'_'+role.toUpperCase(),loginKey='TEST_USERNAME'+suffix,passwordKey='TEST_PASSWORD'+suffix;
 try{return{role,login:username(env[loginKey]),temporaryPassword:password(env[passwordKey],{newPassword:true})};}
 catch{throw Error('Configure valid '+loginKey+' and '+passwordKey+' in .env.runtime before using this test account.');}
}
