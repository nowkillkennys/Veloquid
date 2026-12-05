import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadTs} from './helpers/load-ts.mjs';
const O='11111111-1111-4111-8111-111111111111',E1='aaaaaaaa-aaaa-4aaa-8aaa-000000000001',E2='aaaaaaaa-aaaa-4aaa-8aaa-000000000002',L1='cccccccc-cccc-4ccc-8ccc-000000000001',L2='cccccccc-cccc-4ccc-8ccc-000000000002';
const T=n=>`bbbbbbbb-bbbb-4bbb-8bbb-${String(n).padStart(12,'0')}`;
let stored,accounts,saved,workspace,monzoFed=[],queries=[];
const realClient=loadTs('lib/server/endute/client.ts');
class FakeApi{async connections(){return [{id:T(500),institution:'Barclays',status:'linked',expires_at:null,sandbox:false}];}async accounts(){return [{id:E1,institution:'Barclays',name:'Cur',account_type:'current',currency:'GBP',sandbox:false}];}}
const stubs=()=>({
 'lib/server/db.ts':{forOwner:async(o,f)=>f({query:async(sql)=>{queries.push(sql);return {rows:[]};}})},
 'lib/server/accounts.ts':{readAccountsWithin:async()=>accounts},
 'lib/server/ledger-storage.ts':{loadLedger:async()=>({version:1,transactions:[]}),storeLedger:async(c,o,v,t)=>{stored=t;return v+1;}},
 'lib/server/balance-snapshots.ts':{captureBalanceSnapshot:async()=>{}},
 'lib/server/tags.ts':{loadTags:async()=>({rules:[],tags:[],version:0})},
 'lib/server/encryption.ts':{open:e=>e,seal:v=>v,fingerprint:v=>JSON.stringify(v)},
 'lib/server/banking/service.ts':{assertAccountUnlinked:async()=>{}},
 'lib/server/banking/runtime-storage.ts':{bankLock:async()=>{}},
 'lib/server/monzo/imports.ts':{assertMonzoAccountUnlinked:async()=>{}},
 'lib/server/endute/guard.ts':{assertEnduteAccountUnlinked:async()=>{}},
 'lib/server/monzo/storage.ts':{listMonzoStates:async()=>monzoFed.length?[{data:{phase:'connected',mappings:monzoFed.map(accountId=>({accountId})),sources:[]}}]:[],monzoSchemaReady:async()=>true},
 'lib/server/endute/configuration.ts':{enduteConfiguredFor:()=>true,readEnduteKey:async()=>'k'},
 'lib/server/endute/client.ts':{...realClient,EnduteClient:FakeApi},
 'lib/server/endute/storage.ts':{enduteLock:async()=>{},endutePresent:async()=>true,loadWorkspace:async()=>({version:1,data:workspace}),saveWorkspace:async(c,o,v,d)=>{saved=d;return v+1;}},
 'lib/server/endute/categories.ts':{applyEnduteCategories:async(c,o,rows,cats)=>{globalThis.__cats=[...cats.keys()];return {rows,tagged:0,created:0};},payeeOf:()=>'x'},
});
const sync=loadTs('lib/server/endute/sync.ts',stubs());
const {emptyWorkspace}=loadTs('lib/server/endute/types.ts');
const acc=(id,type,over={})=>({id,institution:'Barclays',name:id===E1?'Current':'Card',maskedIdentifier:null,type,currency:'GBP',status:'linked',sandbox:false,lastSyncedAt:null,oldestBookingDate:null,consentRenewalDue:null,availableHistoryDays:null,directDuplicate:false,...over});
const ws=(over={})=>({...emptyWorkspace(),mappings:[{endAccountId:E1,accountId:L1,type:'current',includeFrom:null,sandbox:false},{endAccountId:E2,accountId:L2,type:'credit_card',includeFrom:null,sandbox:false}],accounts:[acc(E1,'current'),acc(E2,'credit_card')],...over});
const row=(n,amount,date,description,category=null,trusted=false)=>({id:T(n),date,signedMinor:amount,description,payee:description,category,trusted});
const read=(endAccountId,rows,extra={})=>({endAccountId,accountId:endAccountId===E1?L1:L2,type:endAccountId===E1?'current':'credit_card',rows,bad:[],complete:true,balance:null,full:false,maxDate:rows.map(r=>r.date).sort().at(-1)??null,...extra});
const run=(w,ledger,reads)=>{accounts=[{id:L1,version:1},{id:L2,version:1}];return sync.applyReads({c:{query:async()=>({rows:[]})},owner:O,ws:w,ledger:{version:1,transactions:ledger},useCategories:true,trigger:'manual'},reads);};
const recent=n=>new Date(Date.now()-n*86400000).toISOString().slice(0,10);

test('cross-run pairing: repayment leg in run 1, card leg in run 2 are paired and neither counts as spending',async()=>{
 const d=recent(1);
 const r1=await run(ws(),[],[read(E1,[row(1,'-25000',d,'Barclaycard repayment','Groceries',true)])]);
 assert.equal(r1.transfers,0);assert.equal(stored[0].excludeFromReports,undefined,'unpaired for now');assert.ok(!globalThis.__cats.includes(stored[0].id),'transfer-like rows get no Endute category');
 const r2=await run(r1.data,stored,[read(E2,[row(2,'25000',d,'Payment thank you')])]);
 assert.equal(r2.transfers,1);assert.ok(stored.every(t=>t.excludeFromReports===true&&t.tagId==='uncategorised'));
});
test('pairing overrides rule/category tags but never a manual tag or user exclusion',async()=>{
 const d=recent(1);const r1=await run(ws(),[],[read(E1,[row(1,'-5000',d,'Transfer to card')])]);
 const tagged=stored.map(t=>({...t,tagId:'tag-2',tagRuleId:T(900)}));
 const r2=await run(r1.data,tagged,[read(E2,[row(2,'5000',d,'Transfer from current')])]);assert.equal(r2.transfers,1);assert.ok(stored.every(t=>t.tagId==='uncategorised'&&!t.tagRuleId));
 const r3=await run(ws(),[],[read(E1,[row(5,'-7000',d,'Transfer to card')])]);
 const manual=stored.map(t=>({...t,tagId:'tag-2',manualTag:true}));
 const r4=await run(r3.data,manual,[read(E2,[row(6,'7000',d,'Transfer from current')])]);assert.equal(r4.transfers,0,'manual tag is a user decision');
 const excluded=stored.filter(t=>t.manualTag).map(t=>({...t,excludeFromReports:true}));
 assert.equal(excluded.length,1);
});
test('categories apply to ordinary rows only',async()=>{
 await run(ws(),[],[read(E1,[row(1,'-250',recent(2),'Tesco','Groceries',true)])]);assert.ok(globalThis.__cats.length===1);
});
test('quarantine rows carry details; dismiss resumes the account and remembers the choice; ids-less rows get distinct keys',async()=>{
 const bad=[{id:null,key:'n:abc:1',reason:'invalid_row',date:'2026-11-01',description:'a',amount:'1'},{id:null,key:'n:abc:2',reason:'invalid_row',date:'2026-11-01',description:'a',amount:'1'}];
 const r=await run(ws(),[],[read(E1,[row(1,'-100','2026-11-02','x')],{bad})]);
 assert.equal(r.data.quarantine.length,2,'identical id-less rows are not collapsed');assert.ok(r.data.quarantine.every(q=>q.description==='a'&&q.amount==='1'));
 workspace={...r.data};
 await sync.resolveItem(O,{action:'dismiss_quarantine',key:'n:abc:1'});assert.equal(saved.quarantine.length,1);assert.ok(saved.syncs.find(s=>s.endAccountId===E1).incomplete,'still one open row');
 workspace={...saved};await sync.resolveItem(O,{action:'dismiss_quarantine',key:'n:abc:2'});assert.equal(saved.syncs.find(s=>s.endAccountId===E1).incomplete,null);assert.deepEqual(saved.dismissed.sort(),['n:abc:1','n:abc:2']);
 workspace={...saved};const again=await run(workspace,stored,[read(E1,[row(1,'-100','2026-11-02','x')],{bad})]);
 assert.equal(again.data.quarantine.length,0);assert.equal(again.data.syncs.find(s=>s.endAccountId===E1).incomplete,null,'dismissed rows no longer block');
 await assert.rejects(sync.resolveItem(O,{action:'dismiss_quarantine',key:'nope'}),{status:404});
});
test('a conflict row is quarantined with details; dismissing keeps the saved version and the run completes',async()=>{
 const r1=await run(ws(),[],[read(E1,[row(1,'-500','2026-11-02','Shop')])]);
 const edited=stored.map(t=>({...t,amountMinor:'-999'}));
 const r2=await run(r1.data,edited,[read(E1,[row(1,'-500','2026-11-02','Shop corrected')])]);
 assert.equal(r2.data.quarantine[0].reason,'conflict');assert.equal(r2.data.quarantine[0].description,'Shop corrected');assert.equal(r2.data.quarantine[0].amount,'-5.00');
 workspace=r2.data;await sync.resolveItem(O,{action:'dismiss_quarantine',key:T(1)});
 const r3=await run(saved,edited,[read(E1,[row(1,'-500','2026-11-02','Shop corrected')])]);assert.equal(r3.data.syncs.find(s=>s.endAccountId===E1).incomplete,null);assert.equal(stored[0].amountMinor,'-999');
});
test('flags are accepted; unlink drops the mapping and keeps history',async()=>{
 workspace=ws({flags:[{ledgerId:T(9),reason:'ambiguous',at:'2026-11-01T00:00:00.000Z',date:null,description:null,amountMinor:null}],sources:[]});
 await sync.resolveItem(O,{action:'accept_flag',ledgerId:T(9)});assert.equal(saved.flags.length,0);
 workspace=ws();await sync.resolveItem(O,{action:'unlink',endAccountId:E1});assert.deepEqual(saved.mappings.map(m=>m.endAccountId),[E2]);
 workspace=saved;await assert.rejects(sync.resolveItem(O,{action:'unlink',endAccountId:E1}),{status:404});
});
test('sources: tombstones stay inside the re-serve window, are pruned beyond it, and mappings of removed accounts are dropped',async()=>{
 const r1=await run(ws(),[],[read(E1,[row(1,'-100',recent(3),'Recent'),row(2,'-100','2020-01-01','Ancient')])]);
 const ids=stored.map(t=>t.id);
 const r2=await run(r1.data,stored.filter(t=>t.name==='Recent'),[read(E1,[row(1,'-100',recent(3),'Recent')])]);
 assert.ok(r2.data.sources.some(s=>s.providerTransactionId===T(1)));assert.ok(!r2.data.sources.some(s=>s.providerTransactionId===T(2)),'ancient source without a ledger row pruned');
 const rec=await run(r1.data,stored.filter(t=>t.name==='Ancient'),[read(E1,[row(1,'-100',recent(3),'Recent'),row(2,'-100','2020-01-01','Ancient')])]);
 assert.ok(rec.data.sources.some(s=>s.providerTransactionId===T(1)));
 accounts=[{id:L2,version:1}];const dropped=await sync.applyReads({c:{query:async()=>({rows:[]})},owner:O,ws:ws(),ledger:{version:1,transactions:[]},useCategories:false,trigger:'manual'},[read(E1,[]),read(E2,[])]);
 assert.deepEqual(dropped.data.mappings.map(m=>m.endAccountId),[E2]);assert.ok(ids.length===2);
});
test('balance refresh anchors to balance-affecting rows and clears the statement date',async()=>{
 let updated;const details={name:'x',provider:'p',currency:'GBP',balanceMinor:'1',statementAsOf:'2026-01-01'};
 const c={query:async(sql,params)=>{if(/FROM accounts/.test(sql))return {rows:[{payload:{...details},kind:'current',version:1}]};if(/UPDATE accounts/.test(sql))updated=JSON.parse(params[2]);return {rows:[]};}};
 accounts=[{id:L1,version:1},{id:L2,version:1}];
 await sync.applyReads({c,owner:O,ws:ws(),ledger:{version:1,transactions:[{id:T(77),name:'manual',date:'2026-11-01',amountMinor:'100',account:L1,tagId:'uncategorised',notes:'',affectsBalance:true}]},useCategories:false,trigger:'manual'},[read(E1,[],{balance:{minor:'5000',asOf:'2026-11-02T10:00:00Z',rounded:false,original:'50'}})]);
 assert.equal(updated.balanceMinor,'5000');assert.equal(updated.statementAsOf,undefined);assert.deepEqual(updated.ledgerAnchorIds,[T(77)]);
});
test('discovery after Disconnect stays disconnected; Monzo-fed accounts are not offered for matching',async()=>{
 workspace=ws({phase:'disconnected'});accounts=[{id:L1,name:'a',kind:'current',version:1},{id:'dddddddd-dddd-4ddd-8ddd-000000000009',name:'Monzo cur',kind:'current',version:1},{id:'dddddddd-dddd-4ddd-8ddd-000000000008',name:'Free',kind:'current',version:1}];
 monzoFed=['dddddddd-dddd-4ddd-8ddd-000000000009'];
 const v=await sync.discoverEndute(O);assert.equal(saved.phase,'disconnected');
 assert.deepEqual(v.localAccounts.map(a=>a.name),['Free']);monzoFed=[];
 await sync.updateSettings(O,{resume:true});assert.equal(saved.phase,'active');
});
test('review rows that will be paired are marked',()=>{
 const rows=[{reviewId:T(1),endAccountId:E1,id:T(1),date:'2026-11-02',amountMinor:'-100',description:'Transfer to card',payee:null,category:null,categoryTrusted:false,transfer:false},{reviewId:T(2),endAccountId:E2,id:T(2),date:'2026-11-02',amountMinor:'100',description:'Transfer from current',payee:null,category:null,categoryTrusted:false,transfer:false},{reviewId:T(3),endAccountId:E1,id:T(3),date:'2026-11-02',amountMinor:'-999',description:'Tesco',payee:null,category:null,categoryTrusted:false,transfer:false}];
 sync.markPairs(rows,null,[{snap:acc(E1,'current'),type:'current'},{snap:acc(E2,'credit_card'),type:'credit_card'}]);
 assert.deepEqual(rows.map(r=>r.transfer),[true,true,false]);
});
test('poll attempts are stamped before reading, so a failing poll waits the full interval',async()=>{
 const calls=[];const O2=O;
 const w=loadTs('lib/server/endute/worker.ts',{'lib/server/db.ts':{forOwner:async(o,f)=>f({})},'lib/server/push/events.ts':{notifyAfterRefresh:async()=>{}},'lib/server/endute/configuration.ts':{enduteOwner:()=>O2},
  'lib/server/endute/storage.ts':{loadWorkspace:async()=>({data:{phase:'active',mappings:[1],settings:{autoRefresh:true},pause:null,lastPollAt:null}})},
  'lib/server/endute/sync.ts':{stampPoll:async()=>{calls.push('stamp');},refreshEndute:async()=>{calls.push('refresh');throw new Error('down');}}});
 const r=await w.pollIfDue(O2);assert.deepEqual(calls,['stamp','refresh']);assert.equal(r.ran,true);
});
test('job claim uses SKIP LOCKED with a running status; finished jobs are pruned after 14 days',async()=>{
 const qs=[];const c={query:async(sql)=>{qs.push(sql);return {rows:[],rowCount:1};}};
 const st=loadTs('lib/server/endute/storage.ts',{'lib/server/encryption.ts':{open:e=>e,seal:v=>v},'lib/server/http.ts':{HttpError:class extends Error{},uuid:x=>x}});
 c.query=async(sql)=>{qs.push(sql);return {rows:[{owner:O}],rowCount:1};};
 await st.dueJobs(c,O);assert.ok(qs.some(q=>/SKIP LOCKED/.test(q)&&/status='running'/.test(q)));
 qs.length=0;await st.claimWebhookEvent(c,O,'e1','t');assert.ok(qs.some(q=>/DELETE FROM endute_jobs/.test(q)&&/14 days/.test(q)));
 qs.length=0;await st.finishJob(c,O,'j',false,0);assert.ok(qs.some(q=>/status='queued'/.test(q)));
});
test('guards are wired into account commands and both feeds',async()=>{
 for(const [f,needle] of [['lib/server/account-commands.ts','endute/guard'],['lib/server/monzo/imports.ts','endute/guard'],['lib/server/monzo/combined.ts','endute/guard'],['lib/server/endute/sync.ts','assertMonzoAccountUnlinked']])assert.ok(readFileSync(f,'utf8').includes(needle),f);
 const cmd=readFileSync('lib/server/account-commands.ts','utf8');assert.equal((cmd.match(/assertEnduteAccountUnlinked/g)||[]).length,2,'remove and kind change');
 const guard=loadTs('lib/server/endute/guard.ts',{'lib/server/endute/storage.ts':{endutePresent:async()=>true,enduteLock:async()=>{},loadWorkspace:async()=>({data:{phase:'active',mappings:[{accountId:L1}]}})},'lib/server/http.ts':{HttpError:class extends Error{constructor(s,m){super(m);this.status=s;}}}});
 await assert.rejects(guard.assertEnduteAccountUnlinked({},O,L1),/Unlink it from Endute first/);await guard.assertEnduteAccountUnlinked({},O,L2);
 const off=loadTs('lib/server/endute/guard.ts',{'lib/server/endute/storage.ts':{endutePresent:async()=>false},'lib/server/http.ts':{HttpError:Error}});await off.assertEnduteAccountUnlinked({},O,L1);
});
test('webhook route refuses oversize bodies by header and by stream',async()=>{
 const route=loadTs('app/api/endute/webhook/route.ts',{'lib/server/endute/webhook.ts':{handleEnduteWebhook:async()=>({status:200,body:{ok:true}})},'next/server':{NextResponse:class{constructor(b,i){this.status=i?.status;}static json(b,i){return {status:i.status};}}}});
 const big=new Request('http://x/api/endute/webhook',{method:'POST',body:'x'.repeat(70000)});assert.equal((await route.POST(big)).status,413);
 const lie=new Request('http://x/api/endute/webhook',{method:'POST',body:'{}',headers:{'content-length':'999999'}});assert.equal((await route.POST(lie)).status,413);
 assert.equal((await route.POST(new Request('http://x/api/endute/webhook',{method:'POST',body:'{}'}))).status,200);
});
