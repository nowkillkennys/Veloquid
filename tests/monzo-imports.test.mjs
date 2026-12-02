import test,{before,after} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import pg from 'pg';import {loadTs} from './helpers/load-ts.mjs';
loadTs('lib/server/monzo/imports.ts');
assert.ok(process.env.VERIFY_ADMIN_URL,'Disposable database required');const admin=new pg.Pool({connectionString:process.env.VERIFY_ADMIN_URL}),db=loadTs('lib/server/db.ts'),storage=loadTs('lib/server/monzo/storage.ts'),owner=randomUUID(),id=randomUUID();
let pages=0;const now=()=>new Date().toISOString();
class Client {async accounts(){return [{id:'acc_fixture',name:'Synthetic current',accountType:'uk_retail',kind:'current',closed:false}];}async balance(){return {availableMinor:'10000',currency:'GBP',observedAt:now()};}async pots(){return [{id:'pot_fixture',parentId:'acc_fixture',name:'Synthetic pot',availableMinor:'2500',currency:'GBP',observedAt:now(),deleted:false}];}async transactions(){pages++;return {rows:[{id:'tx_fixture',accountId:'acc_fixture',amountMinor:'-1234',currency:'GBP',created:now(),settled:now(),date:now().slice(0,10),description:'Synthetic purchase',status:'booked'},{id:'tx_pending',accountId:'acc_fixture',amountMinor:'-100',currency:'GBP',created:now(),settled:'',date:now().slice(0,10),description:'Synthetic pending',status:'pending'}],nextCursor:null,complete:true};}async refresh(t){return t;}}
const api=loadTs('lib/server/monzo/imports.ts',{'lib/server/db.ts':db,'lib/server/monzo/client.ts':{MonzoClient:Client},'lib/server/monzo/configuration.ts':{monzoConfiguration:async()=>({ownerId:owner,clientId:'oauth_fixture',clientSecret:'synthetic-secret',redirectUri:'http://127.0.0.1:13033/api/monzo/callback'})}});
const accounts=loadTs('lib/server/accounts.ts',{'./db':db});let discovery,mapping;
before(async()=>{await admin.query('INSERT INTO app_users(id,username,password_hash) VALUES($1,$2,$3)',[owner,'verify-'+randomUUID(),'unused']);await db.forOwner(owner,c=>storage.saveMonzoState(c,owner,id,'connection',0,{generation:1,phase:'connected',token:{accessToken:'synthetic-token',refreshToken:null,expiresAt:new Date(Date.now()+3600000).toISOString(),providerUserId:'user_fixture'},lease:null,choices:[],mappings:[],sources:[],preview:null,updatedAt:now()}));});
after(async()=>{await Promise.all([admin.end(),db.financeDb().end(),db.authDb().end()]);});
test('discovery counts main plus pot once, exposes opaque choices and does not create accounts',async()=>{
 discovery=await api.discoverMonzo(owner,id,1);assert.equal(discovery.choices.length,2);const [main,pot]=discovery.choices;assert.equal(BigInt(main.availableMinor)+BigInt(pot.availableMinor),12500n);assert.equal(pot.parentChoiceId,main.choiceId);assert.equal(JSON.stringify(discovery).includes('acc_fixture'),false);assert.equal((await accounts.readAccounts(owner)).length,0);
});
test('reviewed mapping is atomic, idempotent and preserves pot parent with zero starting balances',async()=>{
 const body={action:'map',id,version:discovery.connection.version,acknowledgeCombined:true,choices:discovery.choices.map(r=>({choiceId:r.choiceId,accountId:null,accountVersion:null,name:r.name}))},key=randomUUID();mapping=await api.importMonzo(owner,key,body);assert.deepEqual(await api.importMonzo(owner,key,body),mapping);const rows=await accounts.readAccounts(owner);assert.equal(rows.length,2);assert.equal(rows.find(a=>a.kind==='savings').parentAccountId,rows.find(a=>a.kind==='current').id);assert.ok(rows.every(a=>a.balanceMinor==='0'));
 await assert.rejects(api.importMonzo(owner,randomUUID(),body));
});
test('history is reviewed and session/version-bound; only booked rows save without balance effect',async()=>{
 let review=await api.reviewMonzo(owner,'synthetic-session',{id,version:mapping.connection.version,days:30,choices:[discovery.choices[0].choiceId]});assert.equal(review.rows.length,2);assert.equal(pages,1);const row=review.rows.find(r=>r.status==='booked');
 const body={action:'history',id,version:review.connection.version,previewId:review.previewId,digest:review.digest,acknowledgeCombined:true,rows:[{rowId:row.rowId,excludeFromReports:true}]};
 await assert.rejects(api.importMonzo(owner,randomUUID(),body,'different-session'));const key=randomUUID(),result=await api.importMonzo(owner,key,body,'synthetic-session');assert.deepEqual(await api.importMonzo(owner,key,body,'synthetic-session'),result);
 const ledger=loadTs('lib/server/ledger-storage.ts');const saved=await db.forOwner(owner,c=>ledger.loadLedger(c,owner));assert.equal(saved.transactions.length,1);assert.equal(saved.transactions[0].affectsBalance,false);assert.equal(saved.transactions[0].excludeFromReports,true);assert.ok((await accounts.readAccounts(owner)).every(a=>a.balanceMinor==='0'));
});
test('available balance is a separate explicit versioned action and active mappings block deletion',async()=>{
 const views=await db.forOwner(owner,c=>storage.listMonzoConnections(c,owner));const fresh=await api.discoverMonzo(owner,id,views[0].version),choice=fresh.choices[0],account=(await accounts.readAccounts(owner)).find(a=>a.kind==='current');
 const body={id,version:fresh.connection.version,choiceId:choice.choiceId,accountVersion:account.version,observedAt:choice.observedAt,acknowledgeAvailable:true},key=randomUUID();const result=await api.applyMonzoBalance(owner,key,body);assert.deepEqual(await api.applyMonzoBalance(owner,key,body),result);const updated=(await accounts.readAccounts(owner)).find(a=>a.id===account.id);assert.equal(updated.balanceMinor,'10000');assert.equal(updated.balanceType,'available');
 await assert.rejects(db.forOwner(owner,c=>api.assertMonzoAccountUnlinked(c,owner,account.id)));
});

test('manual deletion tombstones survive repeated history previews',async()=>{
 const ledger=loadTs('lib/server/ledger-storage.ts'),views=await db.forOwner(owner,c=>storage.listMonzoConnections(c,owner));
 await db.forOwner(owner,async c=>{const saved=await ledger.loadLedger(c,owner);await ledger.storeLedger(c,owner,saved.version,[],saved.snapshots);});
 const review=await api.reviewMonzo(owner,'synthetic-session',{id,version:views[0].version,days:30,choices:[discovery.choices[0].choiceId]}),tx=review.rows.find(r=>r.status==='booked');
 const result=await api.importMonzo(owner,randomUUID(),{action:'history',id,version:review.connection.version,previewId:review.previewId,digest:review.digest,acknowledgeCombined:true,rows:[{rowId:tx.rowId,excludeFromReports:false}]},'synthetic-session');assert.equal(result.imported,0);assert.equal((await db.forOwner(owner,c=>ledger.loadLedger(c,owner))).transactions.length,0);
});
test('editing ledger after a preview makes the financial command stale',async()=>{
 const views=await db.forOwner(owner,c=>storage.listMonzoConnections(c,owner));const review=await api.reviewMonzo(owner,'synthetic-session',{id,version:views[0].version,days:30,choices:[discovery.choices[0].choiceId]}),tx=review.rows.find(r=>r.status==='booked'),ledger=loadTs('lib/server/ledger-storage.ts');
 await db.forOwner(owner,async c=>{const saved=await ledger.loadLedger(c,owner);await ledger.storeLedger(c,owner,saved.version,saved.transactions,saved.snapshots);});
 await assert.rejects(api.importMonzo(owner,randomUUID(),{action:'history',id,version:review.connection.version,previewId:review.previewId,digest:review.digest,acknowledgeCombined:true,rows:[{rowId:tx.rowId,excludeFromReports:false}]},'synthetic-session'));
});
