import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const p=loadTs('lib/client/preferences.ts');
const tr=loadTs('lib/client/tag-rules.ts');
const cur={version:4,data:{view:'auto',hidden:false,notifications:false,reportGrouping:'Monthly',feedback:'draft',payday:{mode:'manual',next:'2026-12-25',frequency:'monthly'},institutions:[{id:'a',name:'X',kind:'bank'}]}};
function install(handlers){
  const calls=[];
  globalThis.location={replace:(u)=>calls.push(['replace',u])};
  globalThis.fetch=async(url,init={})=>{
    calls.push([init.method||'GET',url,init.headers,init.body]);
    const h=handlers.shift();
    if(h instanceof Error) throw h;
    return {ok:h.status<300,status:h.status,json:async()=>h.body??{}};
  };
  return calls;
}
const get=(body=cur)=>({status:200,body});

test('prefsBody keeps every stored field and overlays only the patch',()=>{
  const b=JSON.parse(p.prefsBody(cur,{notifications:true}));
  assert.equal(b.version,4);assert.deepEqual(b.data,{...cur.data,notifications:true});
});
test('attemptKey reuses a key only for an identical body',()=>{
  const a={current:null};
  const k1=p.attemptKey(a,'x'),k2=p.attemptKey(a,'x'),k3=p.attemptKey(a,'y');
  assert.equal(k1,k2);assert.notEqual(k1,k3);
});
test('update reads, merges and posts with the owner header and an idempotency key',async()=>{
  const calls=install([get(),{status:200,body:{version:5}}]);
  const r=await p.updatePrefs('u1',{billReminders:false});
  assert.deepEqual(r,{ok:true});
  const post=calls[1];
  assert.equal(post[0],'POST');assert.equal(post[2]['X-Veloquid-Owner'],'u1');assert.match(post[2]['Idempotency-Key'],/^[0-9a-f-]{36}$/);
  assert.deepEqual(JSON.parse(post[3]).data.payday,cur.data.payday);
});
test('an identical retry after a 5xx reuses the key; success clears it',async()=>{
  const a={current:null};
  const calls=install([get(),{status:503},get(),{status:200}]);
  assert.equal((await p.updatePrefs('u1',{feedback:'hi'},a)).ok,false);
  assert.ok(a.current);
  await p.updatePrefs('u1',{feedback:'hi'},a);
  assert.equal(calls[1][2]['Idempotency-Key'],calls[3][2]['Idempotency-Key']);
  assert.equal(a.current,null);
});
test('409 gives the reloaded message and clears the attempt; 400 can show the server error',async()=>{
  const a={current:null};
  install([get(),{status:409}]);
  const r=await p.updatePrefs('u1',{feedback:'a'},a);
  assert.equal(r.status,409);assert.match(r.message,/changed elsewhere/);assert.equal(a.current,null);
  install([get(),{status:400,body:{error:'Invalid payday setting'}}]);
  assert.equal((await p.updatePrefs('u1',{feedback:'a'},a,{serverErrors:true})).message,'Invalid payday setting');
  install([get(),{status:400,body:{error:'secret'}}]);
  assert.equal((await p.updatePrefs('u1',{feedback:'a'},a,{failed:'Nope'})).message,'Nope');
});
test('401 sends the user to sign in; a network failure is reported',async()=>{
  const calls=install([{status:401}]);
  assert.equal((await p.updatePrefs('u1',{})).status,401);assert.deepEqual(calls.at(-1),['replace','/login']);
  install([new Error('offline')]);
  const r=await p.updatePrefs('u1',{});assert.equal(r.status,0);
});
test('saveReportGrouping and savePayday keep their messages and key reuse on the shared client',async()=>{
  let calls=install([get(),{status:500}]);
  assert.equal((await tr.saveReportGrouping('u1','Yearly')).message,"Couldn't save the period");
  assert.equal(JSON.parse(calls[1][3]).data.reportGrouping,'Yearly');
  install([get(),{status:409}]);
  assert.match((await tr.saveReportGrouping('u1','Yearly')).message,/changed elsewhere/);
  install([new Error('x')]);
  assert.equal((await tr.saveReportGrouping('u1','Yearly')).message,"Couldn't reach the server");
  const keys={current:null};const pd={mode:'auto',next:'',frequency:'monthly'};
  calls=install([get(),{status:500},get(),{status:200}]);
  await tr.savePayday('u1',pd,keys);await tr.savePayday('u1',pd,keys);
  assert.equal(calls[1][2]['Idempotency-Key'],calls[3][2]['Idempotency-Key']);
  install([get(),{status:400,body:{error:'Choose a valid payday frequency'}}]);
  assert.equal((await tr.savePayday('u1',pd,keys)).message,'Choose a valid payday frequency');
  assert.equal(keys.current,null);
});
