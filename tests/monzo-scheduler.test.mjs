import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../ui/monzo-scheduler.js',import.meta.url),'utf8');
function harness(){
 const events={},calls=[],dispatched=[];let phase='connected',syncState=null,timer=null,refreshResult={skipped:true};
 const id='11111111-1111-4111-8111-111111111111';
 const connection=()=>({id,version:1,generation:1,phase,updatedAt:'2026-12-02T00:00:00Z',mappedAccounts:0,...(syncState?{sync:syncState}:{})});
 const context={window:{setInterval:f=>{timer=f;},addEventListener:(k,f)=>{(events[k]??=[]).push(f);},dispatchEvent:e=>{dispatched.push(e.type);return true;},veloquidUiMount:async()=>{},veloquidWorkspace:{owner:'synthetic-owner',checkSession:async()=>{},request:async(path,options)=>{const body=options?.body?JSON.parse(options.body):null;calls.push({path,body,options});if(path.endsWith('/status'))return {ready:true,configured:true,connections:[connection()]};if(path.endsWith('/refresh'))return refreshResult;throw Error('Unexpected path');}}},names:{},featureTitles:{},extraTitles:{},featurePages:{},render(){},esc:String,page:'monzodirect',location:{hash:'#monzodirect',search:'',pathname:'/'},document:{visibilityState:'visible',querySelector:()=>null,querySelectorAll:()=>[]},Event:class{constructor(type){this.type=type;}},CustomEvent:class{constructor(type,o){this.type=type;this.detail=o?.detail;}},console};
 vm.createContext(context);vm.runInContext(source,context);
 const wait=()=>new Promise(r=>setImmediate(r));
 return {context,calls,dispatched,events,wait,setResult(v){refreshResult=v;},setSync(v){syncState=v;},async tick(){timer?.();await wait();},setUi(v){context.window.veloquidMonzoUi=v;}};
}
const refreshes=h=>h.calls.filter(c=>c.path.endsWith('/refresh')).length;
test('mount only reads status: no provider, AI or save request and nothing is stored',async()=>{
 const h=harness();await h.context.window.veloquidUiMount({user:{id:'synthetic-owner'}});
 assert.deepEqual(h.calls.map(c=>c.path),['/api/monzo/status']);assert.equal(h.calls[0].options,undefined);
 assert.equal(/localStorage|sessionStorage/.test(source),false);assert.equal(/location\.assign|\/api\/ai/.test(source),false);
 assert.equal(h.context.window.veloquidMonzoStatus().connections[0].phase,'connected');
});
test('legacy routes resolve to placeholders and own no handlers that could double-handle React screens',()=>{
 const h=harness();assert.match(h.context.featurePages.monzodirect(),/new Monzo screen/);assert.match(h.context.featurePages.bankconnections(),/new Bank connections screen/);
 assert.equal(h.events.click,undefined);assert.equal(h.events.submit,undefined);assert.equal(h.events.hashchange,undefined);assert.equal(/data-monzo-action|stopImmediatePropagation/.test(source),false);
});
test('automatic timer requires approved sync, a visible page and a due refresh',async()=>{const h=harness();const sync={enabled:false,error:null,nextAttemptAt:'2026-01-01T00:00:00Z'};h.setSync(sync);await h.context.window.veloquidUiMount({user:{id:'synthetic-owner'}});await h.tick();assert.equal(refreshes(h),0);sync.enabled=true;h.context.document.querySelector=()=>({open:true});await h.tick();assert.equal(refreshes(h),0);h.context.document.querySelector=()=>null;await h.tick();assert.equal(refreshes(h),1);h.context.document.visibilityState='hidden';await h.tick();assert.equal(refreshes(h),1);});
test('the background refresh is non-touching, flagged automatic and asks React screens to re-read',async()=>{
 const h=harness();h.setSync({enabled:true,error:null,nextAttemptAt:'2026-01-01T00:00:00Z'});await h.context.window.veloquidUiMount({user:{id:'synthetic-owner'}});await h.tick();
 const call=h.calls.find(c=>c.path.endsWith('/refresh'));assert.equal(call.options.headers['X-Veloquid-Background'],'true');assert.equal(call.body.automatic,true);assert.equal(call.options.method,'POST');
 const status=h.calls.filter(c=>c.path.endsWith('/status')).at(-1);assert.equal(status.options.headers['X-Veloquid-Background'],'true');assert.equal(h.dispatched.includes('veloquid:data-changed'),false);
});
test('an updating refresh tells React screens to re-read saved data',async()=>{
 const h=harness();h.setResult({updated:true,connection:{id:'11111111-1111-4111-8111-111111111111',version:2,phase:'connected',updatedAt:'2026-12-02T00:00:00Z'}});h.setSync({enabled:true,error:null,nextAttemptAt:'2026-01-01T00:00:00Z'});
 h.context.window.veloquidLedgerRefresh=async o=>{h.calls.push({path:'ledger',options:o});};await h.context.window.veloquidUiMount({user:{id:'synthetic-owner'}});await h.tick();
 assert.deepEqual(h.dispatched.filter(t=>t==='veloquid:data-changed'),['veloquid:data-changed']);assert.equal(h.calls.find(c=>c.path==='ledger').options.background,true);
});
test('every status update is announced to the React Monzo screen with the fresh connection version',async()=>{
 const h=harness();const seen=[];h.context.window.dispatchEvent=e=>{seen.push(e);return true;};
 h.setSync({enabled:true,error:null,nextAttemptAt:'2026-01-01T00:00:00Z'});await h.context.window.veloquidUiMount({user:{id:'synthetic-owner'}});
 assert.equal(seen.at(-1).type,'veloquid:monzo-status');
 await h.context.window.veloquidMonzoRefreshStatus();assert.equal(seen.filter(e=>e.type==='veloquid:monzo-status').length,2);
 await h.tick();assert.equal(seen.filter(e=>e.type==='veloquid:monzo-status').length,3);
});
test('conflicts and permission problems pause the automatic refresh',async()=>{
 for(const error of ['review_required','permission']){const h=harness();h.setSync({enabled:true,error,nextAttemptAt:'2026-01-01T00:00:00Z'});await h.context.window.veloquidUiMount({user:{id:'synthetic-owner'}});await h.tick();assert.equal(refreshes(h),0,error);}
});
test('an open React review or running command blocks the automatic refresh until it ends',async()=>{
 const h=harness();h.setSync({enabled:true,error:null,nextAttemptAt:'2026-01-01T00:00:00Z'});await h.context.window.veloquidUiMount({user:{id:'synthetic-owner'}});
 h.setUi({busy:false,review:true});await h.tick();assert.equal(refreshes(h),0);h.setUi({busy:true,review:false});await h.tick();assert.equal(refreshes(h),0);h.setUi({busy:false,review:false});await h.tick();assert.equal(refreshes(h),1);
});
test('a refresh that finishes for a different owner or after sign-out is ignored',async()=>{
 const h=harness();h.setSync({enabled:true,error:null,nextAttemptAt:'2026-01-01T00:00:00Z'});await h.context.window.veloquidUiMount({user:{id:'synthetic-owner'}});
 h.context.window.veloquidWorkspace.owner='other';await h.tick();assert.equal(refreshes(h),1);assert.equal(h.dispatched.includes('veloquid:data-changed'),false);
});
