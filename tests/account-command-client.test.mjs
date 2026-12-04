import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {postAccountCommand,buildAccountRemove}=loadTs('lib/client/account-update.ts');
// Ported from the removed legacy ui-recovery test: what the React account-command client still guarantees.
const redirects=[];globalThis.location={replace:p=>redirects.push(p)};
const json=(status,body)=>({status,ok:status>=200&&status<300,json:async()=>body});
const posts=[];let handler;globalThis.fetch=async(path,init)=>{posts.push({path,init});return handler(path,init);};
const body=buildAccountRemove({id:'a',version:1});
test('sends the owner header, the supplied idempotency key and returns created ids',async()=>{
  posts.length=0;handler=async()=>json(200,{ids:['x',7,'y']});
  const r=await postAccountCommand('owner-1',body,'key-1');
  assert.deepEqual(r,{ok:true,ids:['x','y']});
  assert.equal(posts[0].path,'/api/account-commands');assert.equal(posts[0].init.headers['Idempotency-Key'],'key-1');assert.equal(posts[0].init.headers['X-Veloquid-Owner'],'owner-1');
});
test('a lost response is retried with the same key so the server returns the saved receipt, not a duplicate',async()=>{
  posts.length=0;handler=async()=>{throw new Error('Response lost');};
  const lost=await postAccountCommand('owner-1',body,'key-2');
  assert.deepEqual(lost,{ok:false,status:0,message:"Couldn't reach the server. Try again"});
  handler=async()=>json(200,{ids:[]});
  assert.equal((await postAccountCommand('owner-1',body,'key-2')).ok,true);
  assert.equal(posts.length,2);assert.equal(posts[0].init.headers['Idempotency-Key'],posts[1].init.headers['Idempotency-Key']);
});
test('a fresh command gets a new key by default',async()=>{
  posts.length=0;handler=async()=>json(200,{ids:[]});
  await postAccountCommand('o',body);await postAccountCommand('o',body);
  assert.notEqual(posts[0].init.headers['Idempotency-Key'],posts[1].init.headers['Idempotency-Key']);
});
test('a stale version (409) asks for a reload; a changed sign-in (401) leaves for /login',async()=>{
  handler=async()=>json(409,{error:'Version stale'});
  const stale=await postAccountCommand('o',body,'k');assert.equal(stale.ok,false);assert.equal(stale.status,409);assert.match(stale.message,/changed elsewhere/);
  redirects.length=0;handler=async()=>json(401,{});
  const out=await postAccountCommand('o',body,'k');assert.equal(out.status,401);assert.deepEqual(redirects,['/login']);
});
test('400 surfaces the server message; other failures stay generic',async()=>{
  handler=async()=>json(400,{error:'Name is required'});assert.equal((await postAccountCommand('o',body,'k')).message,'Name is required');
  handler=async()=>json(500,{error:'secret detail'});assert.equal((await postAccountCommand('o',body,'k')).message,"Couldn't save changes");
});
