import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {loadTs} from './helpers/load-ts.mjs';
const O='11111111-1111-4111-8111-111111111111',E1='aaaaaaaa-aaaa-4aaa-8aaa-000000000001',E2='aaaaaaaa-aaaa-4aaa-8aaa-000000000002',E3='aaaaaaaa-aaaa-4aaa-8aaa-000000000003',L1='cccccccc-cccc-4ccc-8ccc-000000000001',L2='cccccccc-cccc-4ccc-8ccc-000000000002',L3='cccccccc-cccc-4ccc-8ccc-000000000003';
const T=n=>`bbbbbbbb-bbbb-4bbb-8bbb-${String(n).padStart(12,'0')}`;
const cats=loadTs('lib/domain/endute-categories.ts');
const {classifyTransfers}=loadTs('lib/server/endute/transfers.ts');
const target=(c,amt='-1000',o={},type='current')=>{const t=cats.enduteCategoryTarget(c,amt,o,type);return t===null?null:t.tagId??t.name;};

test('two-level Endute categories map by full path, then parent, using built-in tag ids',()=>{
 const expect={'Food & Dining > Groceries':'tag-2','Food & Dining > Coffee Shops':'tag-5','Food & Dining > Restaurants & Dining Out':'tag-5','Food & Dining > Takeaway / Fast Food':'tag-5',
  'Transportation > Fuel':'tag-3','Subscriptions > Streaming & Media':'tag-4','Subscriptions > Fitness & Sports':'tag-4','Shopping > General / Online':'tag-6','Shopping > Clothing':'tag-6','Shopping > Electronics':'tag-6','Shopping > Home Goods':'tag-6',
  'Bills & Utilities > Internet':'tag-4','Bills & Utilities > Water & Sewer':'tag-4','Bills & Utilities > Gas & Electricity':'tag-4','Insurance > Auto':'tag-4','Taxes > Council Tax':'tag-4','Home & Garden > Furniture':'tag-1'};
 for(const [c,tag] of Object.entries(expect))assert.equal(target(c),tag,c);
 assert.equal(target('Something > Else'),null,'unknown stays uncategorised');assert.equal(target('Mystery'),null);
});
test('income-like categories need incoming money; Other Income never lands on a credit card',()=>{
 for(const c of ['Wages & Salary > Net Pay','Investment Income > Interest','Other Income > Reimbursement']){assert.equal(target(c,'250000'),'tag-0',c);assert.equal(target(c,'-250000'),null,c+' outgoing');}
 assert.equal(target('Other Income > Reimbursement','5000',{},'credit_card'),null);assert.equal(target('Other Income > Reimbursement','5000',{},'savings'),'tag-0');assert.equal(target('Wages & Salary > Net Pay','5000',{},'current'),'tag-0');
});
test('categoryMap overrides win: full path first, then parent; Uncategorised leaves the row alone',()=>{
 assert.equal(target('Food & Dining > Coffee Shops','-300',{'Food & Dining > Coffee Shops':'Coffee'}),'Coffee');
 assert.equal(target('Food & Dining > Coffee Shops','-300',{'Food & Dining':'Treats'}),'Treats');
 assert.equal(target('Food & Dining > Coffee Shops','-300',{'Food & Dining':'Treats','Food & Dining > Coffee Shops':'Coffee'}),'Coffee','full path beats parent');
 assert.equal(target('Food & Dining > Groceries','-300',{'Food & Dining > Groceries':'Uncategorised'}),null);
 assert.equal(target('Shopping > Clothing','-300',{'Food & Dining':'Treats'}),'tag-6');
});
test('confidence and source rules are unchanged',()=>{
 assert.equal(cats.categoryTrusted({source:'inferred',confidence:0.85}),true);assert.equal(cats.categoryTrusted({source:'curated',confidence:0.2}),true);assert.equal(cats.categoryTrusted({source:null,confidence:0.9}),true);assert.equal(cats.categoryTrusted({source:'inferred',confidence:0.5}),false);assert.equal(cats.categoryTrusted({}),false);
});
const tr=(id,acct,type,amount,date,text,extra={})=>({ledgerId:id,endAccountId:acct,accountType:type,accountName:acct===E1?'Current':acct===E2?'Card':'Savings',institution:'Endute Sandbox Bank',masked:null,amountMinor:amount,date,text,isNew:true,locked:false,...extra});
test('one-sided card repayment is excluded (never income) and flagged; internal savings moves are excluded and flagged; transfers to other people stay spending',()=>{
 let r=classifyTransfers([tr('card',E2,'credit_card','90000','2026-11-01','Direct Debit payment received - thank you')]);
 assert.deepEqual(r.excluded,['card']);assert.deepEqual(r.flags,[{ledgerId:'card',reason:'one_sided'}]);assert.deepEqual(r.pairs,[]);
 r=classifyTransfers([tr('s1',E3,'savings','-20000','2026-11-01','Standing order - monthly savings'),tr('s2',E3,'savings','-5000','2026-11-02','Transfer to current account')]);
 assert.deepEqual(r.excluded.sort(),['s1','s2']);assert.deepEqual(r.flags.map(f=>f.ledgerId).sort(),['s1','s2']);assert.ok(r.flags.every(f=>f.reason==='one_sided'));
 r=classifyTransfers([tr('c1',E1,'current','-5000','2026-11-02','Transfer to J Smith'),tr('c2',E1,'current','-2500','2026-11-03','Standing order to savings')]);
 assert.deepEqual(r.excluded,['c2'],'internal wording on current excluded; a transfer to a person is not');assert.deepEqual(r.flags.map(f=>f.ledgerId).sort(),['c1','c2']);
 r=classifyTransfers([tr('x',E2,'credit_card','-4000','2026-11-01','Direct Debit payment received')]);assert.deepEqual(r.excluded,[],'only incoming repayments');
 r=classifyTransfers([tr('fee',E2,'credit_card','900','2026-11-01','Interest charge refund thank you')]);assert.deepEqual(r.excluded,[],'costs are never transfers');
 r=classifyTransfers([tr('pay',E1,'current','90000','2026-11-01','Salary')]);assert.deepEqual(r.flags,[]);
});
// ---- applyReads: upgrade a one-sided repayment when the current-account leg arrives ----
let stored,accounts;
const stubs={
 'lib/server/db.ts':{forOwner:async(o,f)=>f({query:async()=>({rows:[]})})},'lib/server/accounts.ts':{readAccountsWithin:async()=>accounts},
 'lib/server/ledger-storage.ts':{loadLedger:async()=>({version:1,transactions:[]}),storeLedger:async(c,o,v,t)=>{stored=t;return v+1;}},'lib/server/balance-snapshots.ts':{captureBalanceSnapshot:async()=>{}},
 'lib/server/tags.ts':{loadTags:async()=>({rules:[],tags:[],version:0})},'lib/server/encryption.ts':{open:e=>e,seal:v=>v,fingerprint:v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')},
 'lib/server/banking/service.ts':{assertAccountUnlinked:async()=>{}},'lib/server/banking/runtime-storage.ts':{bankLock:async()=>{}},'lib/server/monzo/imports.ts':{assertMonzoAccountUnlinked:async()=>{}},
 'lib/server/endute/guard.ts':{assertEnduteAccountUnlinked:async()=>{}},'lib/server/monzo/storage.ts':{listMonzoStates:async()=>[],monzoSchemaReady:async()=>false},
 'lib/server/endute/configuration.ts':{enduteConfiguredFor:()=>true,readEnduteKey:async()=>'k'},
 'lib/server/endute/storage.ts':{enduteLock:async()=>{},endutePresent:async()=>true,loadWorkspace:async()=>({version:1,data:globalThis.__ws}),saveWorkspace:async(c,o,v,d)=>{globalThis.__saved=d;return v+1;}},
 'lib/server/endute/categories.ts':{applyEnduteCategories:async(c,o,rows)=>({rows,tagged:0,created:0}),payeeOf:()=>'x'},
};
const sync=loadTs('lib/server/endute/sync.ts',stubs);
const {emptyWorkspace}=loadTs('lib/server/endute/types.ts');
const snap=(id,type,name)=>({id,institution:'Endute Sandbox Bank',name,maskedIdentifier:null,type,currency:'GBP',status:'linked',sandbox:false,lastSyncedAt:null,oldestBookingDate:null,consentRenewalDue:null,availableHistoryDays:null,transactionCount:null,directDuplicate:false});
const ws=()=>({...emptyWorkspace(),mappings:[{endAccountId:E1,accountId:L1,type:'current',includeFrom:null,sandbox:false},{endAccountId:E2,accountId:L2,type:'credit_card',includeFrom:null,sandbox:false}],accounts:[snap(E1,'current','Current'),snap(E2,'credit_card','Card')]});
const row=(n,amount,date,description)=>({id:T(n),date,signedMinor:amount,description,payee:description,category:null,trusted:false});
const read=(endAccountId,rows)=>({endAccountId,accountId:endAccountId===E1?L1:L2,type:endAccountId===E1?'current':'credit_card',rows,bad:[],complete:true,balance:null,full:false,maxDate:rows[0]?.date??null});
const run=(w,ledger,reads)=>{accounts=[{id:L1,version:1},{id:L2,version:1}];return sync.applyReads({c:{query:async()=>({rows:[]})},owner:O,ws:w,ledger:{version:1,transactions:ledger},useCategories:true,trigger:'manual'},reads);};
const recent=n=>new Date(Date.now()-n*86400000).toISOString().slice(0,10);
test('card repayment with no partner: excluded and flagged; later current-account leg upgrades it to a pair and clears the flag',async()=>{
 const d=recent(2);
 const r1=await run(ws(),[],[read(E2,[row(1,'90000',d,'Direct Debit payment received - thank you')])]);
 assert.equal(stored[0].excludeFromReports,true,'never income');assert.deepEqual(r1.data.flags.map(f=>f.reason),['one_sided']);assert.equal(r1.data.flags[0].description,'Direct Debit payment received - thank you');assert.equal(r1.transfers,0);
 const r2=await run(r1.data,stored,[read(E1,[row(2,'-90000',d,'Direct Debit to Card')])]);
 assert.equal(r2.transfers,1);assert.equal(r2.data.flags.length,0,'flag cleared when paired');assert.ok(stored.every(t=>t.excludeFromReports===true));
});
// ---- history window vs the 1,000-row cap ----
test('window helpers pick the longest window that fits and estimate from Endute counters',()=>{
 const to='2026-12-01',dates=[];for(let i=0;i<1200;i++)dates.push(new Date(Date.parse(to+'T12:00:00Z')-Math.floor(i*730/1200)*86400000).toISOString().slice(0,10));
 const counts=sync.windowCounts(dates,to,730);assert.deepEqual(counts.map(w=>w.days),[730,365,180,90,30]);assert.ok(counts[0].rows>1000);
 const fit=sync.pickWindow(counts,1000);assert.ok(fit<730&&counts.find(w=>w.days===fit).rows<=1000);assert.equal(sync.pickWindow(counts,0),null);assert.equal(sync.pickWindow(counts,5000),730);
 assert.equal(sync.estimateRows({transactionCount:435,oldestBookingDate:'2026-06-04',availableHistoryDays:null},90,new Date('2026-12-01T12:00:00Z')),Math.ceil(435/180*90));
 assert.equal(sync.estimateRows({transactionCount:null,oldestBookingDate:null,availableHistoryDays:null},90),null);
 assert.equal(sync.estimateRows({transactionCount:100,oldestBookingDate:null,availableHistoryDays:50},90),100);
});
test('stageCombined auto-picks a fitting window; an explicit too-long window is refused with the window that fits',async()=>{
 const to=new Date().toISOString().slice(0,10),mk=(n)=>({id:T(n),booking_date:new Date(Date.now()-Math.floor(n*730/1300)*86400000).toISOString().slice(0,10),amount:'-1.00',currency:'GBP',description:'Shop '+n});
 const all=Array.from({length:1300},(_,i)=>mk(i+1));let lastRange;
 class FakeApi{async transactions(id,range){lastRange=range;return {rows:all.filter(t=>t.booking_date>=range.from),invalid:[],pages:3,complete:true,duplicates:0};}async balance(){return {balance:'10.00',currency:'GBP',fetched_at:null};}}
 const realClient=loadTs('lib/server/endute/client.ts');let saved;
 const s=loadTs('lib/server/endute/sync.ts',{...stubs,'lib/server/endute/client.ts':{...realClient,EnduteClient:FakeApi},
  'lib/server/endute/storage.ts':{...stubs['lib/server/endute/storage.ts'],loadWorkspace:async()=>({version:3,data:{...emptyWorkspace(),accounts:[snap(E1,'current','Current')]}}),saveWorkspace:async(c,o,v,d)=>{saved=d;return v+1;}},
  'lib/server/accounts.ts':{readAccountsWithin:async()=>[]},'lib/server/ledger-storage.ts':{loadLedger:async()=>({version:1,transactions:[]})}});
 const sel=[{endAccountId:E1,action:'create',name:'Current'}];
 const view=await s.stageCombined(O,'sess',{selections:sel});
 assert.ok(view.historyDays<730&&view.rows.length<=1000&&view.rows.length>0,`auto window ${view.historyDays} with ${view.rows.length} rows`);assert.ok(view.windows.length>=2);assert.equal(saved.combined.historyDays,view.historyDays);
 await assert.rejects(s.stageCombined(O,'sess',{selections:sel,historyDays:730}),e=>e.status===409&&/days fits/.test(e.message)&&/730 days/.test(e.message));
 const ok=await s.stageCombined(O,'sess',{selections:sel,historyDays:view.historyDays});assert.equal(ok.historyDays,view.historyDays);
 const short=await s.stageCombined(O,'sess',{selections:sel,historyDays:30});assert.equal(short.historyDays,30);assert.ok(short.rows.length<view.rows.length);
 assert.ok(lastRange.from>to.slice(0,0));
});
