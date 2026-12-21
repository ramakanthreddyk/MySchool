import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('Permanent platform admin identity and grant survive deletes without preventing suspension or revocation',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`CREATE SCHEMA app; CREATE SCHEMA app_meta;
   CREATE TABLE app.users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),status text DEFAULT 'active');
   CREATE TABLE app.platform_operator_bindings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid REFERENCES app.users,role text,effective_to timestamptz);
   INSERT INTO app.users DEFAULT VALUES;
   INSERT INTO app.platform_operator_bindings(user_id,role) SELECT id,'operations' FROM app.users;`);
  await db.exec(await readFile(new URL('../database/migrations/0131_platform_admin_retention.sql',import.meta.url),'utf8'));
  assert.equal((await db.query('SELECT * FROM app_meta.protected_platform_admins')).rows.length,1);
  await assert.rejects(db.query('DELETE FROM app.platform_operator_bindings'),error=>['23001','23503'].includes(error.code));
  await assert.rejects(db.query("UPDATE app.platform_operator_bindings SET role='support'"),{code:'23514'});
  await db.exec("UPDATE app.users SET status='disabled'; UPDATE app.platform_operator_bindings SET effective_to=now();");
  await assert.rejects(db.query('DELETE FROM app.platform_operator_bindings'),error=>['23001','23503'].includes(error.code));
  await assert.rejects(db.query('DELETE FROM app.users'),error=>['23001','23503'].includes(error.code));
  await db.exec("INSERT INTO app.platform_operator_bindings(user_id,role,effective_to) SELECT id,'operations',now()+interval '24 hours' FROM app.users; DELETE FROM app.platform_operator_bindings WHERE effective_to>now();");
  await db.exec("INSERT INTO app.platform_operator_bindings(user_id,role) SELECT id,'operations' FROM app.users;");
  assert.equal((await db.query('SELECT * FROM app_meta.protected_platform_admins')).rows.length,2);
 }finally{await db.close();}
});
