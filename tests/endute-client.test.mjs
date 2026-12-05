import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {loadTs} from './helpers/load-ts.mjs';
const {EnduteClient,EnduteError,mapError}=loadTs('lib/server/endute/client.ts');
const {transactionMinor,balanceMinor,storedBalance,MoneyError}=loadTs('lib/server/endute/money.ts');
const {verifyWebhookSignature}=loadTs('lib/server/endute/signature.ts');
const schemas=loadTs('lib/server/endute/schemas.ts');
const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',T=n=>`bbbbbbbb-bbbb-4bbb-8bbb-${String(n).padStart(12,'0')}`;
const tx=(n,extra={})=>({id:T(n),booking_date:'2026-11-01',amount:'-1.50',currency:'GBP',description:'x',...extra});
const res=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
const client=(handler,extra={})=>new EnduteClient(async()=>'edk_abcdefgh_'+'A'.repeat(43),{transport:handler,sleep:async()=>{},...extra});

test('schemas tolerate documented nulls and unknown keys',()=>{
 assert.ok(schemas.connectionSchema.safeParse({id:A,institution:'Bank',status:'linked',expires_at:null,sandbox:false,extra:1}).success);
 assert.ok(schemas.balanceSchema.safeParse({balance:null,fetched_at:null}).success);
 assert.ok(schemas.accountSchema.safeParse({id:A,institution:'B',name:'n',account_type:'current',currency:'GBP',masked_identifier:null,consent_renewal_due:null}).success);
 assert.equal(schemas.transactionSchema.safeParse({...tx(1),enrichment:null,counterparty:null}).success,true);
 assert.equal(schemas.transactionSchema.safeParse({...tx(1),amount:'abc'}).success,false);
});
test('Bearer auth, url guard and pagination only follow api.endute.com',async()=>{
 const seen=[];
 const ok=client(async(url,init)=>{seen.push([String(url),init.headers.Authorization]);return res({next:null,results:[tx(1)]});});
 const r=await ok.transactions(A,{from:'2026-10-01',to:'2026-11-02'});
 assert.equal(r.rows.length,1);assert.match(seen[0][0],/^https:\/\/api\.endute\.com\/v1\/accounts\/.+\/transactions\?from=2026-10-01&to=2026-11-02&include_pending=false$/);assert.match(seen[0][1],/^Bearer edk_/);
 for(const evil of ['https://evil.example/v1/accounts/'+A+'/transactions?cursor=1','http://api.endute.com/v1/accounts/'+A+'/transactions?cursor=1','https://api.endute.com.evil.example/v1/accounts/'+A+'/transactions','https://api.endute.com:444/v1/accounts/'+A+'/transactions','https://api.endute.com/v1/connections']){
  let calls=0;const c=client(async()=>{calls++;return res({next:evil,results:[tx(calls)]});});
  await assert.rejects(c.transactions(A,{from:'2026-10-01',to:'2026-11-02'}),e=>e instanceof EnduteError&&e.code==='invalid_response',evil);
  assert.equal(calls,1,'never requested the foreign next link');
 }
});
test('pagination follows next, de-duplicates, quarantines invalid rows and marks page cap as incomplete',async()=>{
 const base='https://api.endute.com/v1/accounts/'+A+'/transactions';let n=0;
 const c=client(async()=>{n++;return res({next:base+'?cursor='+n,results:[tx(n),tx(1),{id:T(900+n),booking_date:'bad',amount:'1',currency:'GBP'}]});});
 const r=await c.transactions(A,{from:'2026-10-01',to:'2026-11-02'},{maxPages:3});
 assert.equal(r.pages,3);assert.equal(r.complete,false);assert.equal(r.rows.length,3);assert.equal(r.invalid.length,3);assert.ok(r.duplicates>=2);
 assert.equal(r.invalid[0].id,T(901));assert.equal(r.invalid[0].amount,'1');assert.equal(r.invalid[0].date,'bad');
});
test('error envelopes map to codes; lapsed and invalid key are distinct',async()=>{
 assert.equal(mapError(403,{error:{code:'subscription_lapsed',message:'x'}}).code,'subscription_lapsed');
 assert.equal(mapError(401,{error:{code:'invalid_api_key'}}).code,'invalid_api_key');
 assert.equal(mapError(401,{}).code,'not_authenticated');assert.equal(mapError(404,null).code,'not_found');assert.equal(mapError(500,null).code,'unavailable');
 await assert.rejects(client(async()=>res({error:{code:'subscription_lapsed'}},403)).accounts(),{code:'subscription_lapsed'});
});
test('429 honours bounded Retry-After and gives up past the bound',async()=>{
 let n=0,slept=[];
 const c=client(async()=>{n++;return n<3?res({error:{code:'throttled'}},429,{'retry-after':'2'}):res([]);},{sleep:async ms=>{slept.push(ms);}});
 assert.deepEqual(await c.connections(),[]);assert.deepEqual(slept,[2000,2000]);
 await assert.rejects(client(async()=>res({error:{code:'throttled'}},429,{'retry-after':'3600'})).connections(),{code:'throttled'});
 n=0;await assert.rejects(client(async()=>{n++;return res({error:{code:'throttled'}},429,{'retry-after':'1'});}).connections(),{code:'throttled'});assert.equal(n,3);
});
test('redirects and network failures are refused',async()=>{
 await assert.rejects(client(async()=>new Response(null,{status:302,headers:{location:'https://evil.example'}})).connections(),{code:'invalid_response'});
 await assert.rejects(client(async()=>{throw new Error('down');}).connections(),{code:'unavailable'});
});
test('transaction money is exact; balances round half up with provenance',()=>{
 assert.equal(transactionMinor('-12.34'),'-1234');assert.equal(transactionMinor('5'),'500');assert.equal(transactionMinor('0.10'),'10');assert.equal(transactionMinor('1.500'),'150');assert.equal(transactionMinor('-0.00'),'0');
 for(const bad of ['1.234','abc','1e3','','--1','1.','12345678901'])assert.throws(()=>transactionMinor(bad),MoneyError,bad);
 assert.deepEqual({...balanceMinor('10.0050')},{minor:'1001',rounded:true,original:'10.0050'});
 assert.equal(balanceMinor('10.0049').minor,'1000');assert.equal(balanceMinor('-10.0050').minor,'-1001');assert.equal(balanceMinor('10.5000').rounded,false);assert.equal(balanceMinor('-250').minor,'-25000');
 assert.equal(storedBalance('credit_card','-25000'),'25000');assert.equal(storedBalance('credit_card','1000'),'-1000','in-credit card is stored negative, not hidden');assert.equal(storedBalance('current','-5000'),'-5000');
});
test('webhook signature vectors, tamper, replay window and constant-time shape',()=>{
 const secret='whsec_testtesttesttest',body='{"id":"evt_1","type":"webhook.test","data":{}}',ts='1800000000';
 const sig=createHmac('sha256',secret).update(`${ts}.${body}`).digest('hex'),now=1800000000_000;
 assert.deepEqual(verifyWebhookSignature({secret,timestamp:ts,signature:'v1='+sig,rawBody:body,nowMs:now}),{ok:true,variant:'raw'});
 assert.deepEqual(verifyWebhookSignature({secret,timestamp:ts,signature:'v0=abc, v1='+sig,rawBody:body,nowMs:now}),{ok:true,variant:'raw'});
 assert.equal(verifyWebhookSignature({secret,timestamp:ts,signature:'v1='+sig,rawBody:body+' ',nowMs:now}).reason,'mismatch');
 assert.equal(verifyWebhookSignature({secret:'whsec_other00000000000',timestamp:ts,signature:'v1='+sig,rawBody:body,nowMs:now}).reason,'mismatch');
 assert.equal(verifyWebhookSignature({secret,timestamp:ts,signature:'v1='+sig,rawBody:body,nowMs:now+299_000}).ok,true);
 assert.equal(verifyWebhookSignature({secret,timestamp:ts,signature:'v1='+sig,rawBody:body,nowMs:now+301_000}).reason,'stale');
 assert.equal(verifyWebhookSignature({secret,timestamp:ts,signature:'v1='+sig,rawBody:body,nowMs:now-301_000}).reason,'stale');
 for(const [t,s] of [[null,'v1='+sig],[ts,null],['abc','v1='+sig],[ts,'v1=zz'],[ts,'v1='+sig.slice(2)],[ts,sig]])assert.equal(verifyWebhookSignature({secret,timestamp:t,signature:s,rawBody:body,nowMs:now}).reason,'malformed');
});
