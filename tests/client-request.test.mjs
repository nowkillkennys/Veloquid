import test from 'node:test';import assert from 'node:assert/strict';import {loadTs} from './helpers/load-ts.mjs';
const m=loadTs('lib/client/request.ts');
function stub(status,body){const seen=[],redirects=[];globalThis.fetch=async(p,o)=>{seen.push({p,o});return {status,ok:status<400,json:async()=>{if(body===undefined)throw Error('no json');return body;}};};globalThis.location={replace:p=>redirects.push(p)};return {seen,redirects};}
test('sends the owner header, JSON and no-store; background adds the non-touching header',async()=>{
 const s=stub(200,{ok:1});await m.request('o1','/api/x',{method:'POST',body:{a:1}});const h=s.seen[0].o.headers;
 assert.equal(h['X-Veloquid-Owner'],'o1');assert.equal(h['Content-Type'],'application/json');assert.equal(h['X-Veloquid-Background'],undefined);assert.equal(s.seen[0].o.body,'{"a":1}');assert.equal(s.seen[0].o.cache,'no-store');assert.equal(s.seen[0].o.credentials,'same-origin');
 await m.request('o1','/api/x',{background:true});assert.equal(s.seen[1].o.headers['X-Veloquid-Background'],'true');
});
test('401 and Sign-in changed 409 leave for /login',async()=>{
 let s=stub(401,{error:'x'});await assert.rejects(m.request('o','/a'),m.SignedOutError);assert.deepEqual(s.redirects,['/login']);
 s=stub(409,{error:'Sign-in changed. Reload.'});await assert.rejects(m.request('o','/a'),e=>m.isSignedOutError(e));assert.deepEqual(s.redirects,['/login']);
 s=stub(409,{error:'Version conflict'});await assert.rejects(m.request('o','/a'),e=>e.status===409);assert.deepEqual(s.redirects,[]);
});
test('other errors carry the server message and status; confirmSession checks the owner',async()=>{
 stub(500,{error:'Boom'});await assert.rejects(m.request('o','/a'),e=>e.message==='Boom'&&e.status===500);
 let s=stub(200,{user:{id:'o'}});await m.confirmSession('o');assert.deepEqual(s.redirects,[]);
 s=stub(200,{user:{id:'someone-else'}});await assert.rejects(m.confirmSession('o'),m.SignedOutError);assert.deepEqual(s.redirects,['/login']);
});
test('command modules leave for /login on Sign-in changed 409 but keep version conflicts',async()=>{
 const led=loadTs('lib/client/ledger-command.ts'),bud=loadTs('lib/client/budget-command.ts'),redirects=[];
 globalThis.location={replace:(u)=>redirects.push(u)};
 const resp=(status,body)=>{const r={status,ok:status<400,json:async()=>body,clone:()=>r};return r;};
 globalThis.fetch=async()=>resp(409,{error:'Sign-in changed. Reload your workspace.'});
 let r=await led.postLedgerCommand('o',{action:'transaction.remove',id:'x',version:1});assert.equal(r.ok,false);assert.deepEqual(redirects,['/login']);
 redirects.length=0;globalThis.fetch=async()=>resp(409,{error:'Version conflict'});
 r=await bud.postBudgets('o',{},'k');assert.equal(r.status,409);assert.deepEqual(redirects,[]);
 globalThis.fetch=async()=>resp(401,{error:'x'});r=await bud.postBudgets('o',{},'k');assert.deepEqual(redirects,['/login']);
});
