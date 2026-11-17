import {test} from 'node:test';
import assert from 'node:assert/strict';
import {username} from '../backend/auth/passwords.mjs';

test('usernames compare equal after trimming and case normalisation',()=>{
 assert.equal(username('Admin01'),'admin01');
 assert.equal(username(' admin01 '),username('ADMIN01'));
 assert.equal(username('Platform.Admin01'),username('platform.admin01'));
});

test('organisation-code based test usernames follow the agreed convention',()=>{
 assert.equal(username('org.m01-org.admin01'),'org.m01-org.admin01');
 assert.equal(username('platform.admin01'),'platform.admin01');
 const longest='org.'+'a'.repeat(56)+'.admin01';
 assert.throws(()=>username(longest));
});

test('usernames with spaces or disallowed characters are rejected',()=>{
 for(const value of ['admin 01','admin@01','ab'])assert.throws(()=>username(value));
});
