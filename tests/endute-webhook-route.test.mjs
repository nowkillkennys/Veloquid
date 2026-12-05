// Route-level test: loads app/api source, so it runs on the host (see scripts/verify.mjs), not in the app image.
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

test('webhook route refuses oversize bodies by header and by stream',async()=>{
 const route=loadTs('app/api/endute/webhook/route.ts',{'lib/server/endute/webhook.ts':{handleEnduteWebhook:async()=>({status:200,body:{ok:true}})},'next/server':{NextResponse:class{constructor(b,i){this.status=i?.status;}static json(b,i){return {status:i.status};}}}});
 const big=new Request('http://x/api/endute/webhook',{method:'POST',body:'x'.repeat(70000)});assert.equal((await route.POST(big)).status,413);
 const lie=new Request('http://x/api/endute/webhook',{method:'POST',body:'{}',headers:{'content-length':'999999'}});assert.equal((await route.POST(lie)).status,413);
 assert.equal((await route.POST(new Request('http://x/api/endute/webhook',{method:'POST',body:'{}'}))).status,200);
});
