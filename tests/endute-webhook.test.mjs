import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {loadTs} from './helpers/load-ts.mjs';
const O='11111111-1111-4111-8111-111111111111',A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
process.env.VELOQUID_ENDUTE_ENABLED='true';process.env.VELOQUID_ENDUTE_OWNER_ID=O;
const secret='whsec_testtesttesttest';
let events,jobs,codes;const worker={kicked:0};
const configuration=loadTs('lib/server/endute/configuration.ts');
const webhook=loadTs('lib/server/endute/webhook.ts',{
 'lib/server/db.ts':{forOwner:async(o,f)=>f({})},
 'lib/server/endute/configuration.ts':{enduteOwner:configuration.enduteOwner,readWebhookSecret:async()=>secret},
 'lib/server/endute/storage.ts':{endutePresent:async()=>true,claimWebhookEvent:async(c,o,id)=>{if(events.has(id))return false;events.add(id);return true;},enqueueJob:async(c,o,id,kind,payload)=>{jobs.push({id,kind,payload,status:'queued',attempts:0});},saveVerifyCode:async(c,o,code)=>{codes.push(code);}},
 'lib/server/endute/worker.ts':{runEnduteWorker:async()=>{worker.kicked++;}},
});
const fresh=()=>{events=new Set();jobs=[];codes=[];worker.kicked=0;};
const ts=String(Math.floor(Date.now()/1000));
const send=(env,over={})=>{const raw=JSON.stringify(env),sig=createHmac('sha256',secret).update(`${ts}.${raw}`).digest('hex');return webhook.handleEnduteWebhook({raw,timestamp:ts,signature:'v1='+sig,...over});};
test('rejects bad signature, stale timestamps and oversize before persisting anything',async()=>{
 fresh();const raw=JSON.stringify({id:'e1',type:'webhook.test',data:{}});
 assert.equal((await webhook.handleEnduteWebhook({raw,timestamp:ts,signature:'v1='+'0'.repeat(64)})).status,401);
 const old=String(Number(ts)-600),sig=createHmac('sha256',secret).update(`${old}.${raw}`).digest('hex');
 assert.equal((await webhook.handleEnduteWebhook({raw,timestamp:old,signature:'v1='+sig})).status,401);
 assert.equal((await webhook.handleEnduteWebhook({raw:'x'.repeat(70000),timestamp:ts,signature:'v1='+sig})).status,413);
 assert.equal(events.size+jobs.length,0);
});
test('no secret or no owner means 404 (not configured)',async()=>{
 fresh();assert.equal((await webhook.handleEnduteWebhook({raw:'{}',timestamp:ts,signature:'v1=x',secret:null})).status,404);
});
test('verify code is stored; duplicates are acknowledged without a second job',async()=>{
 fresh();let r=await send({id:'v1',type:'webhook.verify',data:{code:'AB12cd34'}});assert.equal(r.status,200);assert.deepEqual(codes,['AB12cd34']);
 const env={id:'e2',type:'account.transactions.available',data:{account_id:A}};
 r=await send(env);assert.equal(r.status,200);assert.equal(jobs.length,1);assert.deepEqual(jobs[0].payload.accountIds,[A]);
 r=await send(env);assert.equal(r.body.duplicate,true);assert.equal(jobs.length,1);
});
test('status change queues a snapshot job; pending and unknown events persist nothing',async()=>{
 fresh();await send({id:'s1',type:'connection.status.changed',data:{}});assert.equal(jobs[0].kind,'status');
 await send({id:'p1',type:'account.pending_transactions.available',data:{account_id:A}});await send({id:'u1',type:'something.else',data:{}});assert.equal(jobs.length,1);
 const bad=await send({nope:true});assert.equal(bad.status,400);
});
test('a persistence failure answers 500 so Endute retries',async()=>{
 const broken=loadTs('lib/server/endute/webhook.ts',{'lib/server/db.ts':{forOwner:async()=>{throw new Error('db down');}},'lib/server/endute/configuration.ts':{enduteOwner:configuration.enduteOwner,readWebhookSecret:async()=>secret},'lib/server/endute/storage.ts':{},'lib/server/endute/worker.ts':{runEnduteWorker:async()=>{}}});
 const raw=JSON.stringify({id:'e9',type:'account.balance.updated',data:{}}),sig=createHmac('sha256',secret).update(`${ts}.${raw}`).digest('hex');
 assert.equal((await broken.handleEnduteWebhook({raw,timestamp:ts,signature:'v1='+sig})).status,500);
});
test('worker marks a job done only after a successful refresh, retries failures',async()=>{
 const finished=[];let refresh,queue;
 const w=loadTs('lib/server/endute/worker.ts',{'lib/server/db.ts':{forOwner:async(o,f)=>f({})},'lib/server/push/events.ts':{notifyAfterRefresh:async()=>{}},'lib/server/endute/configuration.ts':{enduteOwner:()=>O},
  'lib/server/endute/storage.ts':{endutePresent:async()=>true,dueJobs:async()=>queue,finishJob:async(c,o,id,ok,attempts)=>{finished.push([id,ok,attempts]);},loadWorkspace:async()=>({data:{phase:'disconnected',mappings:[],settings:{autoRefresh:true},pause:null,lastPollAt:null}})},
  'lib/server/endute/sync.ts':{refreshEndute:async()=>refresh(),refreshSnapshot:async()=>{}}});
 queue=[{id:'j1',kind:'refresh',attempts:0,payload:{accountIds:[A]}},{id:'j2',kind:'status',attempts:2,payload:{accountIds:[]}}];
 refresh=async()=>{throw new Error('throttled');};await w.runEnduteWorker(O);assert.deepEqual(finished,[['j1',false,0],['j2',true,2]]);
 finished.length=0;queue=[queue[0]];refresh=async()=>({updated:true,imported:2});await w.runEnduteWorker(O);assert.deepEqual(finished,[['j1',true,0]]);
 finished.length=0;refresh=async()=>({skipped:'paused'});await w.runEnduteWorker(O);assert.deepEqual(finished,[['j1',true,0]],'an intentional skip completes the job');
});
test('job backoff is bounded and attempts are capped',()=>{
 const st=loadTs('lib/server/endute/storage.ts',{'lib/server/encryption.ts':{open:e=>e,seal:v=>v},'lib/server/http.ts':{HttpError:class extends Error{},uuid:x=>x}});
 assert.equal(st.backoffMs(1),60000);assert.ok(st.backoffMs(30)<=6*3600_000);assert.equal(st.MAX_JOB_ATTEMPTS,6);
});
test('signature accepts the secret, the part after whsec_, or its base64 decoding (same secret)',async()=>{
 const {createHmac}=await import('node:crypto');
 const {verifyWebhookSignature}=(await import('./helpers/load-ts.mjs')).loadTs('lib/server/endute/signature.ts');
 const rest=Buffer.from('0123456789abcdef0123456789abcdef').toString('base64'),secret='whsec_'+rest,ts=String(Math.floor(Date.now()/1000)),body='{"id":"x"}';
 for(const [variant,key] of [['raw',secret],['unprefixed',rest],['base64',Buffer.from(rest,'base64')]]){
  const sig='v1='+createHmac('sha256',key).update(ts+'.'+body).digest('hex');
  const r=verifyWebhookSignature({secret,timestamp:ts,signature:sig,rawBody:body});
  if(!r.ok||r.variant!==variant)throw new Error('variant '+variant+' failed: '+JSON.stringify(r));
 }
 const bad=verifyWebhookSignature({secret,timestamp:ts,signature:'v1='+'0'.repeat(64),rawBody:body});if(bad.ok)throw new Error('accepted a wrong signature');
});
