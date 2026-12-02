import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID,randomBytes} from 'node:crypto';import {loadTs} from './helpers/load-ts.mjs';
process.env.VELOQUID_DATA_KEY=randomBytes(32).toString('base64');process.env.VELOQUID_COMMAND_KEY=randomBytes(32).toString('hex');
const {MonzoLifecycle}=loadTs('lib/server/monzo/oauth.ts');
const owner=randomUUID(),session='synthetic-session';
function fixture(){const rows=new Map();let exchange=0,refresh=0;const store={async transaction(o,fn){return fn({});},async list(c,o,k){return [...rows.values()].filter(r=>r.kind===k).map(r=>structuredClone(r));},async load(c,o,id,k){const r=rows.get(k+id);return r?structuredClone(r):null;},async save(c,o,id,k,v,data){const old=rows.get(k+id);if((old?.version??0)!==v)throw Error('stale');rows.set(k+id,{id,kind:k,version:v+1,data:structuredClone(data)});return v+1;}};const provider={async exchange(){exchange++;return {accessToken:'synthetic-access',refreshToken:'synthetic-refresh',expiresAt:new Date(Date.now()+60000).toISOString(),providerUserId:'user_fixture'};},async accounts(){return [];},async refresh(t){refresh++;return {...t,accessToken:'rotated',expiresAt:new Date(Date.now()+60000).toISOString()};},async revoke(){}};const service=new MonzoLifecycle(store,provider,async()=>({ownerId:owner,clientId:'oauth_fixture',clientSecret:'synthetic-secret',redirectUri:'http://127.0.0.1:13033/api/monzo/callback'}));return {service,rows,provider,store,get exchange(){return exchange;},get refresh(){return refresh;}};}
test('OAuth is session-bound, single-use and saves token before checking approval',async()=>{
 const f=fixture(),start=await f.service.start(owner,session),url=new URL(start.authorizationUrl);assert.equal(url.origin,'https://auth.monzo.com');const state=url.searchParams.get('state');assert.match(state,/^[A-Za-z0-9_-]{43}$/);
 const returned={state,code:'synthetic-code',error:null,expiresAt:new Date(Date.now()+300000).toISOString()};
 await assert.rejects(f.service.complete(owner,'different-session',returned));assert.equal(f.exchange,0);
 const result=await f.service.complete(owner,session,returned);assert.equal(result.phase,'awaiting_approval');assert.equal(f.exchange,1);assert.equal(JSON.stringify(result).includes('synthetic-access'),false);
 await assert.rejects(f.service.complete(owner,session,returned));assert.equal(f.exchange,1);
 const approved=await f.service.approval(owner,result.id,result.version);assert.equal(approved.phase,'connected');
});
test('wrong owner, expired and cancelled returns never exchange',async()=>{
 for(const mode of ['expired','cancelled','owner']){const f=fixture(),start=await f.service.start(owner,session),state=new URL(start.authorizationUrl).searchParams.get('state');const returned={state,code:'synthetic-code',error:mode==='cancelled'?'access_denied':null,expiresAt:new Date(Date.now()+(mode==='expired'?-1:300000)).toISOString()};await assert.rejects(f.service.complete(mode==='owner'?randomUUID():owner,session,returned));assert.equal(f.exchange,0);}
});
test('uncertain exchange is never retried and disconnect fences reads',async()=>{
 const f=fixture(),start=await f.service.start(owner,session);f.provider.exchange=async()=>{throw Error('uncertain');};const returned={state:new URL(start.authorizationUrl).searchParams.get('state'),code:'synthetic-code',error:null,expiresAt:new Date(Date.now()+300000).toISOString()};await assert.rejects(f.service.complete(owner,session,returned));assert.equal([...f.rows.values()].find(r=>r.kind==='attempt').data.phase,'uncertain');await assert.rejects(f.service.complete(owner,session,returned));
 const g=fixture(),s=await g.service.start(owner,session),c=await g.service.complete(owner,session,{...returned,state:new URL(s.authorizationUrl).searchParams.get('state')});const disconnected=await g.service.disconnect(owner,c.id,c.version);assert.equal(disconnected.phase,'disconnected');await assert.rejects(g.service.access(owner,c.id,async()=>1));
});

test('lost token-save acknowledgement resolves durable state without another exchange',async()=>{
 const f=fixture(),start=await f.service.start(owner,session),original=f.store.transaction.bind(f.store);let lose=true;
 f.store.transaction=async(o,fn)=>{const result=await original(o,fn);if(lose&&[...f.rows.values()].some(r=>r.kind==='attempt'&&r.data.phase==='completed')){lose=false;throw Error('lost commit acknowledgement');}return result;};
 const result=await f.service.complete(owner,session,{state:new URL(start.authorizationUrl).searchParams.get('state'),code:'synthetic-code',error:null,expiresAt:new Date(Date.now()+300000).toISOString()});assert.equal(result.phase,'awaiting_approval');assert.equal(f.exchange,1);
});
test('refresh is one-use; disconnect invalidates an in-flight read result',async()=>{
 const f=fixture(),start=await f.service.start(owner,session),result=await f.service.complete(owner,session,{state:new URL(start.authorizationUrl).searchParams.get('state'),code:'synthetic-code',error:null,expiresAt:new Date(Date.now()+300000).toISOString()});
 const row=f.rows.get('connection'+result.id);row.data.phase='connected';row.data.token.expiresAt=new Date(Date.now()-1000).toISOString();
 let release;const wait=new Promise(r=>release=r);let entered;const ready=new Promise(r=>entered=r);
 const read=f.service.access(owner,result.id,async()=>{entered();await wait;return 'late-result';});await ready;assert.equal(f.refresh,1);
 await assert.rejects(f.service.access(owner,result.id,async()=>1));
 const active=f.rows.get('connection'+result.id);await f.service.disconnect(owner,result.id,active.version);release();await assert.rejects(read);assert.equal(f.refresh,1);
});
test('same-identity reauthorisation retains mappings and source tombstones',async()=>{
 const f=fixture(),start=await f.service.start(owner,session),returned={state:new URL(start.authorizationUrl).searchParams.get('state'),code:'synthetic-code',error:null,expiresAt:new Date(Date.now()+300000).toISOString()},first=await f.service.complete(owner,session,returned);
 const row=f.rows.get('connection'+first.id);row.data.mappings=[{choiceId:randomUUID(),accountId:randomUUID(),parentAccountId:null}];row.data.sources=[{providerAccountId:'acc_fixture',providerTransactionId:'tx_fixture',ledgerId:randomUUID(),status:'removed',last:{providerAccountId:'acc_fixture',providerTransactionId:'tx_fixture',currency:'GBP',signedMinor:'-100',status:'booked',date:'2026-12-01',description:'Synthetic'}}];
 await f.service.disconnect(owner,first.id,row.version);const retry=await f.service.start(owner,session),second=await f.service.complete(owner,session,{...returned,state:new URL(retry.authorizationUrl).searchParams.get('state')});assert.equal(second.id,first.id);const saved=f.rows.get('connection'+second.id);assert.equal(saved.data.mappings.length,1);assert.equal(saved.data.sources[0].status,'removed');assert.equal([...f.rows.values()].filter(r=>r.kind==='connection').length,1);
});
test('lost refresh acknowledgement followed by disconnect does not resume provider reads',async()=>{
 const f=fixture(),start=await f.service.start(owner,session),c=await f.service.complete(owner,session,{state:new URL(start.authorizationUrl).searchParams.get('state'),code:'synthetic-code',error:null,expiresAt:new Date(Date.now()+300000).toISOString()});const row=f.rows.get('connection'+c.id);row.data.phase='connected';row.data.token.expiresAt=new Date(Date.now()-1000).toISOString();
 const original=f.store.transaction.bind(f.store);let lost=false,reads=0;f.store.transaction=async(o,fn)=>{const result=await original(o,fn),saved=f.rows.get('connection'+c.id);if(!lost&&saved.data.token?.accessToken==='rotated'&&saved.data.lease?.kind==='read'){lost=true;saved.data.generation++;saved.data.phase='revocation_uncertain';saved.data.lease=null;throw Error('lost acknowledgement with concurrent disconnect');}return result;};
 await assert.rejects(f.service.access(owner,c.id,async()=>{reads++;return 1;}));assert.equal(reads,0);
});
