import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const O='11111111-1111-4111-8111-111111111111',E1='aaaaaaaa-aaaa-4aaa-8aaa-000000000001',E2='aaaaaaaa-aaaa-4aaa-8aaa-000000000002',L1='cccccccc-cccc-4ccc-8ccc-000000000001',L2='cccccccc-cccc-4ccc-8ccc-000000000002';
const T=n=>`bbbbbbbb-bbbb-4bbb-8bbb-${String(n).padStart(12,'0')}`;
let stored,accounts;
const stubs={
 'lib/server/db.ts':{forOwner:async(o,f)=>f({query:async(sql)=>({rows:[]})})},
 'lib/server/accounts.ts':{readAccountsWithin:async()=>accounts},
 'lib/server/ledger-storage.ts':{loadLedger:async()=>({version:1,transactions:[]}),storeLedger:async(c,o,v,t)=>{stored=t;return v+1;}},
 'lib/server/balance-snapshots.ts':{captureBalanceSnapshot:async()=>{}},
 'lib/server/tags.ts':{loadTags:async()=>({rules:[],tags:[],version:0})},
 'lib/server/encryption.ts':{open:e=>e,seal:v=>v,fingerprint:v=>JSON.stringify(v)},
 'lib/server/monzo/imports.ts':{assertMonzoAccountUnlinked:async()=>{}},
 'lib/server/endute/guard.ts':{assertEnduteAccountUnlinked:async()=>{}},
 'lib/server/banking/service.ts':{assertAccountUnlinked:async()=>{}},
 'lib/server/banking/runtime-storage.ts':{bankLock:async()=>{}},
 'lib/server/monzo/storage.ts':{listMonzoStates:async()=>[],monzoSchemaReady:async()=>false},
 'lib/server/endute/configuration.ts':{enduteConfiguredFor:()=>true,readEnduteKey:async()=>'k'},
 'lib/server/endute/storage.ts':{enduteLock:async()=>{},endutePresent:async()=>true,loadWorkspace:async()=>({}),saveWorkspace:async()=>1},
 'lib/server/endute/categories.ts':{applyEnduteCategories:async(c,o,rows)=>({rows,tagged:0,created:0}),payeeOf:()=>'x'},
};
const sync=loadTs('lib/server/endute/sync.ts',stubs);
const {emptyWorkspace}=loadTs('lib/server/endute/types.ts');
const {classifyTransfers}=loadTs('lib/server/endute/transfers.ts');
const cats=loadTs('lib/domain/endute-categories.ts');
const {pollDue}=loadTs('lib/server/endute/worker.ts',{'lib/server/db.ts':{},'lib/server/push/events.ts':{},'lib/server/endute/configuration.ts':{},'lib/server/endute/storage.ts':{},'lib/server/endute/sync.ts':{}});
const ws=(over={})=>({...emptyWorkspace(),mappings:[{endAccountId:E1,accountId:L1,type:'current',includeFrom:null,sandbox:false},{endAccountId:E2,accountId:L2,type:'savings',includeFrom:null,sandbox:false}],
 accounts:[{id:E1,institution:'Barclays',name:'Current',maskedIdentifier:'**1234',type:'current',currency:'GBP',status:'linked',sandbox:false,lastSyncedAt:null,oldestBookingDate:null,consentRenewalDue:null,availableHistoryDays:null,directDuplicate:false},{id:E2,institution:'Barclays',name:'Savings',maskedIdentifier:'**9876',type:'savings',currency:'GBP',status:'linked',sandbox:false,lastSyncedAt:null,oldestBookingDate:null,consentRenewalDue:null,availableHistoryDays:null,directDuplicate:false}],...over});
const row=(n,amount,date='2026-11-02',extra={})=>({id:T(n),date,signedMinor:amount,description:extra.description??'Shop '+n,payee:'Shop '+n,category:null,trusted:false});
const read=(endAccountId,rows,extra={})=>({endAccountId,accountId:endAccountId===E1?L1:L2,type:endAccountId===E1?'current':'savings',rows,bad:[],complete:true,balance:null,full:false,maxDate:rows.map(r=>r.date).sort().at(-1)??null,...extra});
const run=(w,ledger,reads)=>{accounts=[{id:L1,version:1},{id:L2,version:1}];return sync.applyReads({c:{query:async()=>({rows:[]})},owner:O,ws:w,ledger:{version:1,transactions:ledger},useCategories:false,trigger:'manual'},reads);};

test('import de-duplicates on the Endute id across runs and keeps manual edits',async()=>{
 const first=await run(ws(),[],[read(E1,[row(1,'-500'),row(2,'-700')])]);
 assert.equal(first.imported,2);const ledger1=stored;
 const second=await run(first.data,ledger1,[read(E1,[row(1,'-500'),row(2,'-700'),row(3,'-100')])]);
 assert.equal(second.imported,1,'only the new id imports');assert.equal(stored.length,3);
 const edited=ledger1.map(t=>t.id===ledger1[0].id?{...t,tagId:'tag-2',manualTag:true,name:'Mine'}:t);
 const third=await run(second.data,edited,[read(E1,[row(1,'-500')])]);assert.equal(third.imported,0);
 assert.equal(stored.find(t=>t.id===ledger1[0].id).name,'Mine');
});
test('incomplete run (invalid rows) quarantines, imports valid rows, holds checkpoint and balance',async()=>{
 const base=ws({syncs:[{endAccountId:E1,checkpoint:'2026-10-20',lastFullAt:null,lastRunAt:null,lastSuccessAt:null,incomplete:null,balance:{minor:'100',asOf:null,rounded:false,original:'1'}}]});
 const r=await run(base,[],[read(E1,[row(1,'-500','2026-11-02')],{bad:[{id:T(77),key:T(77),reason:'invalid_row',date:'2026-11-02',description:'junk',amount:'x'}],complete:true,balance:{minor:'999',asOf:null,rounded:false,original:'9.99'}})]);
 const s=r.data.syncs.find(x=>x.endAccountId===E1);
 assert.equal(r.imported,1);assert.equal(r.data.quarantine.length,1);assert.equal(r.data.quarantine[0].txId,T(77));assert.equal(r.data.quarantine[0].description,'junk');
 assert.equal(s.checkpoint,'2026-10-20','checkpoint held');assert.equal(s.balance.minor,'100','balance held');assert.equal(s.incomplete.reason,'invalid_rows');assert.equal(r.data.lastRun.ok,false);
 const clean=await run(r.data,stored,[read(E1,[row(1,'-500','2026-11-02')],{balance:{minor:'999',asOf:null,rounded:false,original:'9.99'}})]);
 const c=clean.data.syncs.find(x=>x.endAccountId===E1);assert.equal(c.checkpoint,'2026-11-02');assert.equal(c.incomplete,null);assert.equal(clean.data.quarantine.length,0);
});
test('a conflicting row holds only that account',async()=>{
 const first=await run(ws(),[],[read(E1,[row(1,'-500')])]);
 const tampered=stored.map(t=>({...t,amountMinor:'-999'}));
 const r=await run(first.data,tampered,[read(E1,[row(1,'-500','2026-11-02',{description:'Shop 1 corrected'})]),read(E2,[row(9,'-50')])]);
 assert.equal(r.data.syncs.find(s=>s.endAccountId===E1).incomplete.reason,'conflict');assert.equal(r.data.syncs.find(s=>s.endAccountId===E2).incomplete,null);
});
const tr=(id,acct,type,amount,date,text,extra={})=>({ledgerId:id,endAccountId:acct,accountType:type,accountName:acct===E1?'Current':'Savings',institution:'Barclays',masked:null,amountMinor:amount,date,text,isNew:true,locked:false,...extra});
test('transfer rules: own-account pair, card repayment, costs, ambiguity, locks',()=>{
 let r=classifyTransfers([tr('a',E1,'current','-10000','2026-11-02','Transfer to savings'),tr('b',E2,'savings','10000','2026-11-02','From current')]);
 assert.deepEqual(r.pairs,[['a','b']]);
 r=classifyTransfers([tr('a',E1,'current','-25000','2026-11-02','CARD PAYMENT'),tr('b',E2,'credit_card','25000','2026-11-03','Payment thank you')]);
 assert.equal(r.pairs.length,1,'card repayment is a transfer, not spending');
 r=classifyTransfers([tr('a',E1,'current','-300','2026-11-02','Monthly account fee'),tr('b',E2,'savings','300','2026-11-02','Interest charge')]);
 assert.equal(r.pairs.length,0,'fees and interest stay costs');
 r=classifyTransfers([tr('a',E1,'current','-5000','2026-11-02','x'),tr('b',E2,'savings','5000','2026-11-02','y'),tr('c',E2,'savings','5000','2026-11-03','z')]);
 assert.equal(r.pairs.length,0);assert.ok(r.flags.some(f=>f.reason==='ambiguous'));
 r=classifyTransfers([tr('a',E1,'current','-5000','2026-11-02','Tesco'),tr('b',E2,'savings','5000','2026-11-05','Refund')]);
 assert.equal(r.pairs.length,0,'no evidence: flagged, not paired');assert.ok(r.flags.length>0);
 r=classifyTransfers([tr('a',E1,'current','-5000','2026-11-02','transfer'),tr('b',E2,'savings','5000','2026-11-02','transfer',{locked:true,isNew:false})]);
 assert.equal(r.pairs.length,0,'user-decided rows untouched');
});
test('applied transfer pair is excluded from reports on both legs',async()=>{
 const r=await run(ws(),[],[read(E1,[row(1,'-10000','2026-11-02',{description:'Transfer to savings'})]),read(E2,[row(2,'10000','2026-11-02',{description:'Transfer from current'})])]);
 assert.equal(r.transfers,1);assert.ok(stored.every(t=>t.excludeFromReports===true));
});
test('category opt-in thresholds and mapping',()=>{
 assert.equal(cats.categoryTrusted({source:'rule',confidence:0.1}),true);assert.equal(cats.categoryTrusted({source:'inferred',confidence:0.8}),true);
 assert.equal(cats.categoryTrusted({source:'inferred',confidence:0.79}),false);assert.equal(cats.categoryTrusted(null),false);assert.equal(cats.categoryTrusted({source:'bank'}),true);
 assert.deepEqual({...cats.enduteCategoryTarget('Groceries','-100')},{tagId:'tag-2'});assert.equal(cats.enduteCategoryTarget('Income','-100'),null);assert.equal(cats.enduteCategoryTarget('Income','100').tagId,'tag-0');
 assert.equal(cats.enduteCategoryTarget('Weird','-1'),null);assert.equal(cats.enduteCategoryTarget('Groceries','-1',{groceries:'Uncategorised'}),null);assert.equal(cats.enduteCategoryTarget('Weird','-1',{weird:'Pets'}).name,'Pets');
 const n=sync.normaliseRows([{id:T(1),booking_date:'2026-11-01',amount:'-1.50',currency:'GBP',description:'d',enrichment:{category:'Groceries',source:'inferred',confidence:0.5}},{id:T(2),booking_date:'2026-11-01',amount:'-1.505',currency:'GBP',description:'d'},{id:T(3),booking_date:'2026-11-01',amount:'1',currency:'EUR',description:'d'}]);
 assert.equal(n.ok.length,1);assert.equal(n.ok[0].trusted,false);assert.deepEqual(n.bad.map(b=>b.reason),['bad_amount','currency']);
});
test('skip-direct Monzo and sandbox refusal in the real workspace',()=>{
 assert.equal(sync.directDuplicate({institution:'Monzo Bank'},true),true);assert.equal(sync.directDuplicate({institution:'Monzo'},false),false);assert.equal(sync.directDuplicate({institution:'Barclays'},true),false);
 const real=emptyWorkspace(),acct=(sandbox)=>({type:'current',currency:'GBP',sandbox});
 assert.equal(sync.eligibility(acct(true),real).ok,false,'sandbox refused by default');assert.equal(sync.eligibility(acct(false),real).ok,true);
 const sb={...real,settings:{...real.settings,allowSandbox:true}};assert.equal(sync.eligibility(acct(true),sb).ok,true);assert.equal(sync.eligibility(acct(false),sb).ok,false);
 assert.equal(sync.eligibility({type:'investment',currency:'GBP',sandbox:false},real).ok,false);assert.equal(sync.eligibility({type:'current',currency:'USD',sandbox:false},real).ok,false);
 const view=sync.discoveryView(1,{...real,accounts:[{id:E1,institution:'Monzo',name:'M',maskedIdentifier:null,type:'current',currency:'GBP',status:'linked',sandbox:false,lastSyncedAt:null,oldestBookingDate:null,consentRenewalDue:null,availableHistoryDays:null,directDuplicate:true}]},[]);
 assert.equal(view.accounts[0].defaultAction,'skip');
});
test('automatic runs pause on incomplete, suspended, lapsed or auto-refresh off; manual still reads',()=>{
 const w=ws();const acc=[{id:E1,institution:'Barclays',status:'linked'},{id:E2,institution:'Barclays',status:'linked'}];
 assert.deepEqual(sync.eligibleForRun(w,{trigger:'poll'},acc,[]).ids,[E1,E2]);
 assert.equal(sync.eligibleForRun({...w,pause:'subscription_lapsed'},{trigger:'poll'}).skipped,'paused');
 assert.equal(sync.eligibleForRun({...w,pause:'subscription_lapsed'},{trigger:'manual'}).ids.length,2);
 assert.equal(sync.eligibleForRun({...w,settings:{...w.settings,autoRefresh:false}},{trigger:'webhook'}).skipped,'auto_refresh_off');
 assert.equal(sync.eligibleForRun({...w,phase:'disconnected'},{trigger:'manual'}).skipped,'not_connected');
 const inc={...w,syncs:[{endAccountId:E1,checkpoint:null,lastFullAt:null,lastRunAt:null,lastSuccessAt:null,incomplete:{reason:'conflict',count:1,at:'2026-11-01T00:00:00.000Z'},balance:null}]};
 assert.deepEqual(sync.eligibleForRun(inc,{trigger:'poll'},acc,[]).ids,[E2]);assert.deepEqual(sync.eligibleForRun(inc,{trigger:'manual'}).ids,[E1,E2]);
 assert.deepEqual(sync.eligibleForRun(w,{trigger:'poll'},[{...acc[0],status:'suspended'},acc[1]],[]).ids,[E2]);
 assert.deepEqual(sync.eligibleForRun(w,{trigger:'poll'},acc,[{institution:'Barclays',status:'expired'}]).ids,[]);
 assert.deepEqual(sync.eligibleForRun(w,{trigger:'webhook',accountIds:[E2]},acc,[]).ids,[E2]);
 const now=Date.parse('2026-11-10T12:00:00Z'),due={phase:'active',mappings:[1],settings:{autoRefresh:true},pause:null,lastPollAt:'2026-11-10T09:00:00Z'};
 assert.equal(pollDue(due,now),true);assert.equal(pollDue({...due,lastPollAt:'2026-11-10T11:00:00Z'},now),false);assert.equal(pollDue({...due,pause:'invalid_key'},now),false);assert.equal(pollDue({...due,mappings:[]},now),false);assert.equal(pollDue({...due,phase:'disconnected'},now),false);
});
test('refresh windows: 10-day overlap, weekly full reconciliation, first full',()=>{
 const at=new Date('2026-11-20T10:00:00Z'),w=ws();
 assert.equal(sync.windowFor(w,E1,at).full,true);
 const rec=ws({syncs:[{endAccountId:E1,checkpoint:'2026-11-18',lastFullAt:'2026-11-16T10:00:00.000Z',lastRunAt:null,lastSuccessAt:null,incomplete:null,balance:null}]});
 const win=sync.windowFor(rec,E1,at);assert.equal(win.full,false);assert.equal(win.from,'2026-11-08');assert.equal(win.to,'2026-11-20');
 assert.equal(sync.windowFor(ws({syncs:[{...rec.syncs[0],lastFullAt:'2026-11-10T10:00:00.000Z'}]}),E1,at).full,true);
});
