import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const stub={};
const api=loadTs('lib/server/monzo/webhook.ts',{'lib/server/db.ts':{forOwner:()=>{throw new Error('no db in unit test');}},'lib/server/monzo/configuration.ts':{monzoConfiguration:async()=>({ownerId:'00000000-0000-4000-8000-000000000000'})},'lib/server/monzo/storage.ts':stub,'lib/server/monzo/combined.ts':{refreshCombined:async()=>{throw new Error('not expected');}}});
test('webhook secret must be configured, well-formed and match exactly',()=>{
 const secret='s'.repeat(40);delete process.env.VELOQUID_MONZO_WEBHOOK_SECRET;
 assert.equal(api.webhookSecretMatches(secret),false);
 process.env.VELOQUID_MONZO_WEBHOOK_SECRET=secret;
 assert.equal(api.webhookSecretMatches(secret),true);
 assert.equal(api.webhookSecretMatches('s'.repeat(39)+'t'),false);
 assert.equal(api.webhookSecretMatches('short'),false);
 assert.equal(api.webhookSecretMatches(secret+'/../x'),false);
 delete process.env.VELOQUID_MONZO_WEBHOOK_SECRET;
});
test('webhook ignores unknown events and malformed account ids without touching storage',async()=>{
 for(const body of [null,[],{},{type:'account.closed',data:{account_id:'acc_1'}},{type:'transaction.created',data:{}},{type:'transaction.created',data:{account_id:'pot_1'}},{type:'transaction.created',data:{account_id:"acc_1'; DROP"}}])
  assert.deepEqual(await api.handleMonzoWebhook(body),{ignored:true});
});
test('registration requires automatic refresh (sync.enabled) and registers nothing otherwise',async()=>{
 const secret='s'.repeat(40);process.env.VELOQUID_MONZO_WEBHOOK_SECRET=secret;
 const row=(enabled)=>({data:{phase:'connected',sync:{enabled,choiceIds:['c1']},choices:[{choiceId:'c1',providerId:'acc_1',kind:'current'}]}});
 let current=row(false),registered=0;
 const reg=loadTs('lib/server/monzo/webhook.ts',{
  'lib/server/db.ts':{forOwner:async(o,f)=>f({})},
  'lib/server/monzo/configuration.ts':{monzoConfiguration:async()=>({ownerId:'o1'})},
  'lib/server/monzo/storage.ts':{loadMonzoState:async()=>current},
  'lib/server/http.ts':{appOrigin:()=>new URL('https://veloquid.example'),HttpError:class extends Error{constructor(status,m){super(m);this.status=status;}}},
  'lib/server/monzo/client.ts':{MonzoClient:class{webhooks(){return [];}registerWebhook(){registered++;}}},
  'lib/server/monzo/oauth.ts':{monzoLifecycle:()=>({access:async(o,id,fn)=>fn('t',undefined)})},
  'lib/server/monzo/combined.ts':{}});
 await assert.rejects(reg.registerMonzoWebhooks('o1','id'),{status:409,message:/automatic refresh/});assert.equal(registered,0);
 current=row(true);
 assert.deepEqual(await reg.registerMonzoWebhooks('o1','id'),{accounts:1,added:1,existing:0});assert.equal(registered,1);
 delete process.env.VELOQUID_MONZO_WEBHOOK_SECRET;
});
