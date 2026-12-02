import {test,before,after} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {hash,Algorithm} from '@node-rs/argon2';import pg from 'pg';import {loadTs} from './helpers/load-ts.mjs';
const base=process.env.VERIFY_BASE_URL,origin=process.env.VERIFY_ORIGIN;
if(!base||origin!=='http://127.0.0.1:13033'||!process.env.VERIFY_ADMIN_URL)throw Error('Disposable verification scope required');
const db=loadTs('lib/server/db.ts');
const admin=new pg.Pool({connectionString:process.env.VERIFY_ADMIN_URL,max:2}),password='Synthetic-Verification-Only-2026!';let user,other,cookie='',ids,snapshot,confirmed;
async function request(path,{body,owner=user?.id,method=body?'POST':'GET',headers={}}={}){const r=await fetch(base+path,{method,headers:{Origin:origin,Cookie:cookie,'X-Veloquid-Owner':owner||'','Content-Type':'application/json',...headers},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json(),headers:r.headers};}
async function signIn(){const r=await request('/api/auth/login',{body:{username:user.username,password}});assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];}
before(async()=>{
 const passwordHash=await hash(password,{algorithm:Algorithm.Argon2id,memoryCost:19456,timeCost:2,parallelism:1});
 user={id:randomUUID(),username:'verify.insight.'+randomUUID().replaceAll('-','')};other={id:randomUUID(),username:'verify.other.'+randomUUID().replaceAll('-','')};
 for(const row of [user,other])await admin.query('INSERT INTO app_users(id,username,password_hash) VALUES($1,$2,$3)',[row.id,row.username,passwordHash]);
 await signIn();
 const a=await request('/api/account-commands',{body:{action:'accounts.create',accounts:[{name:'Synthetic card',provider:'Fixture',kind:'credit_card',balance:'100',included:true},{name:'Synthetic savings',provider:'Fixture',kind:'savings',balance:'20',included:true},{name:'Card in credit',provider:'Fixture',kind:'credit_card',balance:'-10',included:true}]},headers:{'Idempotency-Key':randomUUID()}});assert.equal(a.status,200);ids=a.data.ids;
});
after(async()=>{await db.financeDb().end();await admin.end();});
test('insights API enforces authentication, owner, origin and strict fields',async()=>{
 assert.equal((await request('/api/insights',{owner:other.id})).status,409);
 assert.equal((await request('/api/insights',{headers:{Cookie:''}})).status,401);
 assert.equal((await request('/api/insights',{body:{period:'2026-12'},headers:{Origin:'https://untrusted.invalid'}})).status,403);
 assert.equal((await request('/api/insights?unknown=1')).status,400);
 snapshot=(await request('/api/insights')).data;assert.equal(snapshot.accounts.length,3);assert.equal(snapshot.facts.find(f=>f.id==='debt').amountMinor,'10000');assert.equal(snapshot.preview.options.some(o=>o.text.includes('Synthetic card')),false);
});
const term=()=>({accountId:ids[0],version:snapshot.accounts.find(a=>a.id===ids[0]).version,annualRateBps:3450,rateType:'purchase',source:'User checked synthetic statement',sourceDate:'2026-11-30',page:1,simpleBalance:true});
const scenario=()=>({action:'debt',period:snapshot.period,snapshotId:snapshot.snapshotId,startMonth:'2026-12',paymentMinor:'3000',terms:[{...term(),confirmation:confirmed.confirmation}]});
test('confirmed APR powers exact owned-account scenarios and tampering fails',async()=>{
 const r=await request('/api/insights',{body:{action:'confirm',period:snapshot.period,snapshotId:snapshot.snapshotId,term:term()}});assert.equal(r.status,200);confirmed=r.data;
 const result=await request('/api/insights',{body:scenario()});assert.equal(result.status,200);assert.equal(result.data.kind,'debt');assert.ok(result.data.results.baseline.months>0);assert.equal(result.data.preview.options.some(o=>o.id==='extra25'),true);
 assert.equal((await request('/api/insights',{body:{...scenario(),terms:[{...scenario().terms[0],annualRateBps:3500}]}})).status,400);
 assert.equal((await request('/api/insights',{body:{...scenario(),balanceMinor:'1'}})).status,400);
 assert.equal((await request('/api/insights',{body:{action:'confirm',period:snapshot.period,snapshotId:snapshot.snapshotId,term:{...term(),accountId:ids[2]}}})).status,400);
 const savings=await request('/api/insights',{body:{action:'savings',period:snapshot.period,snapshotId:snapshot.snapshotId,startMonth:'2026-12',accountId:ids[1],targetMinor:'10000',contributionMinor:'2000'}});assert.equal(savings.status,200);assert.equal(savings.data.results.savings.months,4);
});
test('mixed and promotional terms must reconcile and remain bound through calculation',async()=>{
 const profile={accountId:ids[0],version:term().version,rateType:'mixed',source:'Synthetic split statement',simpleBalance:false,allocationConfirmed:true,components:[{id:'purchase',kind:'purchase',balanceMinor:'5000',annualRateBps:3450,priority:1},{id:'transfer',kind:'balance_transfer',balanceMinor:'5000',annualRateBps:3450,priority:2,promoRateBps:0,promoEndsOn:'2027-01-15'}]};
 const approved=await request('/api/insights',{body:{action:'confirm',period:snapshot.period,snapshotId:snapshot.snapshotId,term:profile}});assert.equal(approved.status,200);
 const body={...scenario(),paymentMinor:'1000',terms:[{...profile,confirmation:approved.data.confirmation}]};
 const r=await request('/api/insights',{body});assert.equal(r.status,200);assert.ok(r.data.results.baseline.promotions.length);assert.ok(r.data.preview.options.some(o=>o.id.startsWith('promo-deadline')));
 assert.equal((await request('/api/insights',{body:{...body,terms:[{...body.terms[0],components:profile.components.map(c=>({...c,...(c.promoEndsOn?{promoEndsOn:'2027-02-15'}:{})}))}]}})).status,400);
 assert.equal((await request('/api/insights',{body:{action:'confirm',period:snapshot.period,snapshotId:snapshot.snapshotId,term:{...profile,components:[profile.components[0]]}}})).status,400);
});
test('APR confirmation does not survive a different login session',async()=>{await signIn();assert.equal((await request('/api/insights',{body:scenario()})).status,400);});
test('disabled AI cannot issue requests and stale records are rejected',async()=>{
 assert.equal((await request('/api/insights/explain',{body:{period:snapshot.period,snapshotId:snapshot.snapshotId,consent:true,scenario:null}})).status,503);
 const ledger=(await request('/api/ledger')).data;
 const r=await request('/api/ledger',{body:{action:'transaction.create',version:ledger.version,transaction:{name:'Synthetic spend',date:new Date().toISOString().slice(0,10),amount:'-1',account:ids[1],tagId:'uncategorised',notes:'',affectsBalance:true}},headers:{'Idempotency-Key':randomUUID()}});assert.equal(r.status,200);
 assert.equal((await request('/api/insights',{body:scenario()})).status,409);
});
test('durable quota limits concurrent attempts, counts failures and has owner RLS',async()=>{
 const {reserveAiAttempt}=loadTs('lib/server/insights/usage.ts',{'../db':db});
 const release=await reserveAiAttempt(user.id);await assert.rejects(reserveAiAttempt(user.id),e=>e.status===429);await release();
 for(let i=1;i<10;i++){const done=await reserveAiAttempt(user.id);await done();}
 await assert.rejects(reserveAiAttempt(user.id),e=>e.status===429);
 const visible=await db.forOwner(other.id,async c=>(await c.query('SELECT * FROM ai_usage WHERE user_id=$1',[user.id])).rows);assert.equal(visible.length,0);
 const oldRelease=await reserveAiAttempt(other.id);
 await admin.query("UPDATE ai_usage SET lease_until=now()-interval '1 second' WHERE user_id=$1",[other.id]);
 const newRelease=await reserveAiAttempt(other.id);await oldRelease();
 await assert.rejects(reserveAiAttempt(other.id),e=>e.status===429);await newRelease();
 const race=await Promise.allSettled([reserveAiAttempt(other.id),reserveAiAttempt(other.id)]);
 assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
 await race.find(r=>r.status==='fulfilled').value();
 const flags=await admin.query("SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE relname='ai_usage'");assert.equal(flags.rows[0].relforcerowsecurity,true);
});
