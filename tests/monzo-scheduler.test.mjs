import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {loadTs} from './helpers/load-ts.mjs';
const path='lib/monzo/scheduler.ts';const source=readFileSync(new URL('../'+path,import.meta.url),'utf8');
const id='11111111-1111-4111-8111-111111111111';
function harness(){
 const calls=[],emitted=[];let phase='connected',syncState=null,refreshResult={skipped:true},visible=true,interacting=false,failRefresh=null;
 const connection=()=>({id,version:1,generation:1,phase,updatedAt:'2026-12-02T00:00:00Z',mappedAccounts:0,...(syncState?{sync:syncState}:{})});
 const request=owner=>async(p,options)=>{calls.push({owner,path:p,options});if(p.endsWith('/status'))return {ready:true,configured:true,connections:[connection()]};if(p.endsWith('/refresh')){if(failRefresh)throw Error(failRefresh);return refreshResult;}throw Error('Unexpected path');};
 const env={visible:()=>visible,interacting:()=>interacting,emit:(type,detail)=>{emitted.push({type,detail});},now:()=>Date.parse('2026-12-04T00:00:00Z')};
 const {createMonzoScheduler}=loadTs(path,{'@/lib/client/request':{request:async()=>{throw Error('network');}}});
 const s=createMonzoScheduler({request,env});
 return {s,calls,emitted,env,setResult(v){refreshResult=v;},setSync(v){syncState=v;},setVisible(v){visible=v;},setInteracting(v){interacting=v;},fail(m){failRefresh=m;}};
}
const refreshes=h=>h.calls.filter(c=>c.path.endsWith('/refresh')).length;
const due={enabled:true,error:null,nextAttemptAt:'2026-01-01T00:00:00Z'};
test('start only reads status: no provider, AI or save request and nothing is stored',async()=>{
 const h=harness();await h.s.start('synthetic-owner');
 assert.deepEqual(h.calls.map(c=>c.path),['/api/monzo/status']);assert.equal(h.calls[0].options,undefined);
 assert.equal(/localStorage|sessionStorage/.test(source),false);assert.equal(/location\.assign|\/api\/ai/.test(source),false);
 assert.equal(h.s.getStatus().connections[0].phase,'connected');
});
test('automatic timer requires approved sync, a visible page and a due refresh',async()=>{
 const h=harness();const sync={enabled:false,error:null,nextAttemptAt:'2026-01-01T00:00:00Z'};h.setSync(sync);await h.s.start('synthetic-owner');await h.s.automaticRefresh();assert.equal(refreshes(h),0);
 sync.enabled=true;h.setInteracting(true);await h.s.automaticRefresh();assert.equal(refreshes(h),0);h.setInteracting(false);await h.s.automaticRefresh();assert.equal(refreshes(h),1);
 h.setVisible(false);await h.s.automaticRefresh();assert.equal(refreshes(h),1);
});
test('not yet due, or no status yet, means no refresh',async()=>{
 const h=harness();h.setSync({enabled:true,error:null,nextAttemptAt:'2027-01-01T00:00:00Z'});await h.s.start('synthetic-owner');await h.s.automaticRefresh();assert.equal(refreshes(h),0);
 const g=harness();await g.s.automaticRefresh();assert.equal(g.calls.length,0);
});
test('the background refresh is non-touching, flagged automatic and does not ask React to re-read when nothing changed',async()=>{
 const h=harness();h.setSync(due);await h.s.start('synthetic-owner');await h.s.automaticRefresh();
 const call=h.calls.find(c=>c.path.endsWith('/refresh'));assert.equal(call.options.background,true);assert.equal(call.options.body.automatic,true);assert.equal(call.options.body.id,id);assert.equal(call.options.method,'POST');assert.equal(call.owner,'synthetic-owner');
 const status=h.calls.filter(c=>c.path.endsWith('/status')).at(-1);assert.equal(status.options.background,true);assert.equal(h.emitted.some(e=>e.type==='veloquid:data-changed'),false);
});
test('an updating refresh tells React screens to re-read saved data, once',async()=>{
 const h=harness();h.setResult({updated:true,connection:{id,version:2,phase:'connected',updatedAt:'2026-12-02T00:00:00Z'}});h.setSync(due);await h.s.start('synthetic-owner');await h.s.automaticRefresh();
 assert.equal(h.emitted.filter(e=>e.type==='veloquid:data-changed').length,1);
});
test('every status update is announced with the fresh connection',async()=>{
 const h=harness();h.setSync(due);await h.s.start('synthetic-owner');const n=()=>h.emitted.filter(e=>e.type==='veloquid:monzo-status').length;
 assert.equal(n(),1);assert.equal(h.emitted.at(-1).detail.connections[0].id,id);
 await h.s.refreshStatus();assert.equal(n(),2);await h.s.automaticRefresh();assert.equal(n(),3);
});
test('conflicts and permission problems pause the automatic refresh',async()=>{
 for(const error of ['review_required','permission']){const h=harness();h.setSync({...due,error});await h.s.start('synthetic-owner');await h.s.automaticRefresh();assert.equal(refreshes(h),0,error);}
});
test('an open React review or running command blocks the automatic refresh until it ends',async()=>{
 const h=harness();h.setSync(due);await h.s.start('synthetic-owner');
 h.s.setUi({busy:false,review:true});await h.s.automaticRefresh();assert.equal(refreshes(h),0);h.s.setUi({busy:true,review:false});await h.s.automaticRefresh();assert.equal(refreshes(h),0);h.s.setUi({busy:false,review:false});await h.s.automaticRefresh();assert.equal(refreshes(h),1);
});
test('a refresh that finishes after sign-out or for a different session is ignored',async()=>{
 const h=harness();h.setSync(due);await h.s.start('synthetic-owner');
 const p=h.s.automaticRefresh();h.s.stop();await p;assert.equal(refreshes(h),1);assert.equal(h.s.getStatus(),null);assert.equal(h.emitted.some(e=>e.type==='veloquid:data-changed'),false);
 await h.s.automaticRefresh();assert.equal(refreshes(h),1);
 await h.s.start('other-owner');assert.equal(h.calls.at(-1).owner,'other-owner');
});
test('a failed background refresh re-reads status in the background and reports the error',async()=>{
 const h=harness();h.setSync(due);h.fail('Monzo unavailable');await h.s.start('synthetic-owner');await h.s.automaticRefresh();
 const status=h.calls.filter(c=>c.path.endsWith('/status')).at(-1);assert.equal(status.options.background,true);
 assert.deepEqual(h.emitted.filter(e=>e.type==='veloquid:monzo-background-error').map(e=>e.detail),['Monzo unavailable']);
 h.fail(null);await h.s.automaticRefresh();assert.equal(refreshes(h),2);
});
test('attach runs a 60 s timer plus focus and visibility triggers, and pagehide resets',async()=>{
 const h=harness();h.setSync(due);await h.s.start('synthetic-owner');const ev={},dev={};let timer=null,ms=0,cleared=false;
 const detach=h.s.attach({setInterval:(f,m)=>{timer=f;ms=m;return 1;},clearInterval:()=>{cleared=true;},addEventListener:(k,f)=>{ev[k]=f;},removeEventListener(){}},{addEventListener:(k,f)=>{dev[k]=f;},removeEventListener(){}});
 assert.equal(ms,60000);assert.ok(ev.focus&&dev.visibilitychange&&ev.pagehide);
 const wait=()=>new Promise(r=>setImmediate(r));timer();await wait();assert.equal(refreshes(h),1);
 ev.focus();await wait();assert.equal(refreshes(h),2);dev.visibilitychange();await wait();assert.equal(refreshes(h),3);
 ev.pagehide();await h.s.automaticRefresh();assert.equal(refreshes(h),3);assert.equal(h.s.getStatus(),null);detach();assert.equal(cleared,true);
});
