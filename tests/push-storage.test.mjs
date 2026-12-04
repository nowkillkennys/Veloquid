import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {loadTs} from './helpers/load-ts.mjs';
process.env.VELOQUID_DATA_KEY=randomBytes(32).toString('base64');process.env.VELOQUID_COMMAND_KEY=randomBytes(32).toString('hex');
process.env.VELOQUID_ORIGIN='https://veloquid.example';
const owner='11111111-1111-4111-8111-111111111111';
let fakeForOwner;
const store=loadTs('lib/server/push/storage.ts',{'lib/server/db.ts':{forOwner:(o,f)=>fakeForOwner(o,f)}});
// In-memory pg stand-in: per-owner advisory lock held until the transaction ends, unique(user_id,endpoint_hash).
function makeDb(){
 const rows=new Map();let tail=Promise.resolve();const log=[];
 const tx=async(work)=>{let release;const mine=tail.then(()=>new Promise(r=>{release=r;}));const prev=tail;tail=mine;let locked=false;
  const c={query:async(sql,p=[])=>{log.push(sql);
   if(sql.includes('pg_advisory_xact_lock')){await prev;locked=true;return {rows:[]};}
   if(sql.startsWith('SELECT id FROM push_subscriptions')){await new Promise(r=>setImmediate(r));const r=[...rows.values()].find(x=>x.hash===p[1]);return {rows:r?[{id:r.id}]:[]};}
   if(sql.startsWith('SELECT count')){return {rows:[{n:rows.size}]};}
   if(sql.startsWith('INSERT INTO push_subscriptions')){await new Promise(r=>setImmediate(r));if([...rows.values()].some(x=>x.hash===p[2]))return {rowCount:0,rows:[]};rows.set(p[1],{id:p[1],hash:p[2]});return {rowCount:1,rows:[]};}
   if(sql.startsWith('UPDATE push_subscriptions')){return {rowCount:1,rows:[]};}
   if(sql.startsWith('DELETE FROM push_subscriptions')){const n=rows.size;rows.clear();return {rowCount:n};}
   if(sql.includes('to_regclass')){return {rows:[{ready:true}]};}
   return {rows:[],rowCount:0};}};
  try{return await work(c);}finally{if(!locked){/* lock never taken */}release();}};
 return {rows,log,tx};
}
const sub=(n)=>({endpoint:'https://web.push.apple.com/'+n,p256dh:'p',auth:'a'});
test('concurrent saves of the same endpoint yield one row and no error',async()=>{
 const db=makeDb();
 const results=await Promise.all(Array.from({length:6},()=>db.tx((c)=>store.saveSubscription(c,owner,sub('same')))));
 assert.equal(new Set(results).size,1);assert.equal(db.rows.size,1);
});
test('the 10-device cap holds under concurrent different-endpoint saves',async()=>{
 const db=makeDb();
 const out=await Promise.allSettled(Array.from({length:14},(_,i)=>db.tx((c)=>store.saveSubscription(c,owner,sub('d'+i)))));
 assert.equal(out.filter(r=>r.status==='fulfilled').length,10);assert.equal(db.rows.size,10);
 for(const r of out.filter(r=>r.status==='rejected'))assert.equal(r.reason.status,409);
 const again=await db.tx((c)=>store.saveSubscription(c,owner,sub('d0')));assert.ok(again,'an existing device can still refresh at the cap');
});
test('saveSubscription takes the per-owner lock and uses ON CONFLICT',async()=>{
 const db=makeDb();await db.tx((c)=>store.saveSubscription(c,owner,sub('x')));
 assert.ok(db.log[0].includes('pg_advisory_xact_lock'));assert.ok(db.log.some(s=>s.includes('ON CONFLICT (user_id,endpoint_hash)')));
});
test('prunePushSent never deletes baseline keys',async()=>{
 const seen=[];await store.prunePushSent({query:async(sql)=>{seen.push(sql);return {rows:[]};}},owner);
 assert.match(seen[0],/key NOT LIKE '%-baseline'/);assert.match(seen[0],/60 days/);
});
test('removeAllPushSubscriptions deletes the owner rows when the schema exists',async()=>{
 const db=makeDb();await db.tx((c)=>store.saveSubscription(c,owner,sub('q')));
 fakeForOwner=(o,f)=>db.tx(f);await store.removeAllPushSubscriptions(owner);assert.equal(db.rows.size,0);
});
test('sign-out-all and password change remove push subscriptions; single sign-out does not',async()=>{
 const calls=[],queries=[];
 const auth=loadTs('lib/server/auth.ts',{
  'next/headers':{cookies:async()=>({get:()=>({value:'t'.repeat(43)})})},
  '@node-rs/argon2':{verify:async()=>true},
  'lib/server/db.ts':{authDb:()=>({query:async(sql)=>{queries.push(sql);return {rows:[{user_id:owner,password_hash:'h',disabled:false}]};},connect:async()=>({query:async(sql)=>{queries.push(sql);return {rows:[{password_hash:'h',disabled:false}]};},release(){}})})},
  'lib/server/push/storage.ts':{removeAllPushSubscriptions:async(o)=>{calls.push(o);queries.push('PUSH');}},
 });
 await auth.logout(false);assert.equal(calls.length,0);
 await auth.logout(true);assert.deepEqual(calls,[owner]);
 assert.ok(queries.indexOf('PUSH')<queries.findIndex(q=>q.startsWith('DELETE FROM app_sessions WHERE user_id=(')),'subscriptions removed before sessions');
 const src=readFileSync(new URL('../lib/server/auth.ts',import.meta.url),'utf8');
 const at=src.indexOf('await removeAllPushSubscriptions(owner)');assert.ok(at>0&&src.indexOf('DELETE FROM app_sessions WHERE user_id=$1')<at&&at<src.indexOf('COMMIT',at)&&src.lastIndexOf('BEGIN',at)>0,'password change removes them before commit');
});
test('offline page has no inline script or handler (CSP is nonce-only)',()=>{
 const html=readFileSync(new URL('../public/offline.html',import.meta.url),'utf8');
 assert.ok(!/<script|onclick|onload|javascript:/i.test(html));assert.match(html,/Pull down or reopen to try again/);
});
test('VAPID subject must be https or mailto, else push is not configured',()=>{
 const set=(k,v)=>{if(v===undefined)delete process.env[k];else process.env[k]=v;};
 set('VELOQUID_PUSH_ENABLED','true');set('VELOQUID_VAPID_PUBLIC_KEY','P'.repeat(87));
 const cfg=()=>loadTs('lib/server/push/config.ts');
 set('VELOQUID_VAPID_SUBJECT',undefined);set('VELOQUID_ORIGIN','https://veloquid.example');
 assert.equal(cfg().pushConfigured(),true);assert.equal(cfg().vapidSubject(),'https://veloquid.example');
 set('VELOQUID_ORIGIN','http://127.0.0.1:13032');set('VELOQUID_LOCAL_DEMO','true');
 assert.equal(cfg().pushConfigured(),false,'http origin is not a valid subject');
 set('VELOQUID_VAPID_SUBJECT','mailto:me@example.com');assert.equal(cfg().pushConfigured(),true);
 for(const bad of ['http://x.example','ftp://x','me@example.com','mailto:','javascript:1','https://']){set('VELOQUID_VAPID_SUBJECT',bad);assert.equal(cfg().pushConfigured(),false,bad);}
 set('VELOQUID_VAPID_SUBJECT','https://veloquid.example/contact');assert.equal(cfg().pushConfigured(),true);
 set('VELOQUID_VAPID_SUBJECT',undefined);set('VELOQUID_ORIGIN','https://veloquid.example');set('VELOQUID_LOCAL_DEMO',undefined);
});
