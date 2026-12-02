import test from 'node:test';import assert from 'node:assert/strict';import {loadTs} from './helpers/load-ts.mjs';
const {MonzoClient,normaliseBalance,normaliseTransaction}=loadTs('lib/server/monzo/client.ts');
const token={accessToken:'synthetic-access',refreshToken:'synthetic-refresh',expiresAt:'2026-12-02T20:00:00Z',providerUserId:'user_fixture'};
const credentials=async()=>({clientId:'oauth_fixture',clientSecret:'synthetic-client-secret',redirectUri:'http://127.0.0.1:13033/api/monzo/callback'});
const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
const tx=(extra={})=>({id:'tx_fixture',account_id:'acc_fixture',amount:-1234,currency:'GBP',created:'2026-12-01T12:00:00Z',description:'Synthetic purchase',settled:'2026-12-01T13:00:00Z',...extra});
test('normalisers preserve exact available money and explicit settlement status',()=>{
 assert.equal(normaliseBalance({balance:10000,total_balance:12500,currency:'GBP'}).availableMinor,'10000');
 assert.equal(normaliseBalance({balance:-100,currency:'GBP'}).availableMinor,'-100');
 for(const balance of [1.2,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>normaliseBalance({balance,currency:'GBP'}));
 assert.equal(normaliseTransaction(tx(),'acc_fixture').amountMinor,'-1234');
 assert.equal(normaliseTransaction(tx({settled:''}),'acc_fixture').status,'pending');
 assert.equal(normaliseTransaction(tx({settled:undefined}),'acc_fixture').status,'review');
 assert.equal(normaliseTransaction(tx({decline_reason:'OTHER'}),'acc_fixture').status,'declined');
 assert.throws(()=>normaliseTransaction(tx(),'acc_other'));assert.throws(()=>normaliseTransaction(tx({amount:-1.5}),'acc_fixture'));
});
test('token exchange is bounded, confidential and bound to the configured client',async()=>{
 let calls=0;const client=new MonzoClient(credentials,async(url,init)=>{calls++;assert.equal(new URL(url).origin,'https://api.monzo.com');assert.equal(new URL(url).pathname,'/oauth2/token');assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');assert.equal(new URLSearchParams(init.body).get('client_secret'),'synthetic-client-secret');assert.equal(new URLSearchParams(init.body).get('code'),'synthetic-code');return json({access_token:'synthetic-access',refresh_token:'synthetic-refresh',client_id:'oauth_fixture',user_id:'user_fixture',token_type:'Bearer',expires_in:21600});});
 const result=await client.exchange('synthetic-code',AbortSignal.timeout(1000));assert.equal(calls,1);assert.equal(result.providerUserId,'user_fixture');assert.ok(Date.parse(result.expiresAt)>Date.now());
 const wrong=new MonzoClient(credentials,async()=>json({access_token:'synthetic',client_id:'oauth_other',user_id:'user_fixture',token_type:'Bearer',expires_in:10}));await assert.rejects(wrong.exchange('code',AbortSignal.timeout(1000)));
});
test('accounts, pots and history use only fixed GET endpoints and retain parent ownership',async()=>{
 const calls=[];const client=new MonzoClient(credentials,async(url,init)=>{const u=new URL(url);calls.push(u.pathname);assert.equal(init.method,'GET');assert.equal(init.headers.Authorization,'Bearer synthetic-access');
 if(u.pathname==='/accounts')return json({accounts:u.searchParams.get('account_type')==='uk_retail'?[{id:'acc_fixture',description:'Synthetic current',type:'uk_retail'}]:[]});
 if(u.pathname==='/pots'){assert.equal(u.searchParams.get('current_account_id'),'acc_fixture');return json({pots:[{id:'pot_fixture',name:'Synthetic pot',balance:2500,currency:'GBP',deleted:false}]});}
 if(u.pathname==='/balance')return json({balance:10000,total_balance:12500,currency:'GBP'});
 assert.equal(u.pathname,'/transactions');assert.equal(u.searchParams.get('limit'),'100');return json({transactions:[tx(),tx({id:'tx_pending',settled:''})]});});
 assert.equal((await client.accounts(token,AbortSignal.timeout(1000)))[0].kind,'current');
 assert.equal((await client.pots(token,'acc_fixture',AbortSignal.timeout(1000)))[0].parentId,'acc_fixture');
 assert.equal((await client.balance(token,'acc_fixture',AbortSignal.timeout(1000))).availableMinor,'10000');
 const page=await client.transactions(token,'acc_fixture',{from:'2026-12-01T00:00:00Z',to:'2026-12-02T00:00:00Z'},null,AbortSignal.timeout(1000));assert.equal(page.complete,true);assert.equal(page.rows[1].status,'pending');assert.equal(calls.includes('/pots/pot_fixture/deposit'),false);
});
test('refresh identity changes, provider errors and malformed pages fail without retries',async()=>{
 for(const status of [401,403,429,500]){let calls=0;const client=new MonzoClient(credentials,async()=>{calls++;return new Response(JSON.stringify({error:'private diagnostic synthetic-secret'}),{status});});await assert.rejects(client.accounts(token,AbortSignal.timeout(1000)),e=>!e.message.includes('synthetic-secret'));assert.equal(calls,1);}
 const changed=new MonzoClient(credentials,async()=>json({access_token:'new-token',refresh_token:'new-refresh',client_id:'oauth_fixture',user_id:'user_other',token_type:'Bearer',expires_in:10}));await assert.rejects(changed.refresh(token,AbortSignal.timeout(1000)));
 const repeated=new MonzoClient(credentials,async()=>json({transactions:[tx(),tx()]}));await assert.rejects(repeated.transactions(token,'acc_fixture',{from:'2026-12-01T00:00:00Z',to:'2026-12-02T00:00:00Z'},null,AbortSignal.timeout(1000)));
});
test('full pages require another page and redirects/oversized bodies are rejected',async()=>{
 const rows=Array.from({length:100},(_,i)=>tx({id:'tx_'+String(i).padStart(3,'0')}));
 const full=new MonzoClient(credentials,async()=>json({transactions:rows}));
 const page=await full.transactions(token,'acc_fixture',{from:'2026-12-01T00:00:00Z',to:'2026-12-02T00:00:00Z'},null,AbortSignal.timeout(1000));
 assert.equal(page.complete,false);assert.equal(page.nextCursor,'tx_099');
 await assert.rejects(full.transactions(token,'acc_fixture',{from:'2026-12-01T00:00:00Z',to:'2026-12-02T00:00:00Z'},'tx_099',AbortSignal.timeout(1000)));
 for(const response of [new Response(null,{status:302,headers:{Location:'https://example.invalid'}}),new Response('x'.repeat(2*1024*1024+1))]){
  const client=new MonzoClient(credentials,async()=>response);await assert.rejects(client.accounts(token,AbortSignal.timeout(1000)));
 }
});
