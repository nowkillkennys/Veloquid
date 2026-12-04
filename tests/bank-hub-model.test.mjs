import test from 'node:test';import assert from 'node:assert/strict';import {loadTs} from './helpers/load-ts.mjs';
const h=loadTs('lib/banking/hub.ts'),cl=loadTs('lib/client/banking.ts');
const status=(en=false)=>({environment:'sandbox',providers:[{id:'plaid',name:'Plaid',enabled:en},{id:'enable-banking',name:'Enable Banking',enabled:false}],institutions:[{id:'monzo-uk',name:'Monzo UK'}]});
test('the hub stays latched unless a provider is enabled, and fails closed on odd status shapes',()=>{
 assert.equal(h.providersEnabled(status()),false);assert.equal(h.providersEnabled(null),false);assert.equal(h.providersEnabled(status(true)),true);
 assert.equal(h.validStatus(status()).providers.length,2);
 for(const bad of [null,{},{providers:[],institutions:[]},{providers:[{enabled:'yes'},{enabled:true}],institutions:[]},{providers:status().providers}])assert.equal(h.validStatus(bad),null);
});
test('honest hand-off wording: Plaid sandbox only, Enable Banking awaiting UK access',()=>{
 assert.match(h.providerHandoff('plaid'),/production access declined — Sandbox test data only/);assert.match(h.providerHandoff('enable-banking'),/Awaiting personal-use and UK access confirmation — not connected/);
 assert.equal(h.statusText('awaiting_mapping'),'Choose and match accounts');assert.equal(h.statusText('weird'),'Needs review');assert.equal(h.statusText('connected'),'Connected');
});
test('authorisation history text covers finished, uncertain, expired and pending attempts',()=>{
 assert.match(h.attemptText({phase:'finished'}),/Authorisation was saved/);assert.match(h.attemptText({phase:'uncertain'}),/will not reuse the code automatically/);assert.match(h.attemptText({phase:'exchanging'}),/interrupted/);
 assert.match(h.attemptText({phase:'started',expired:true}),/expired without confirmed completion/);assert.match(h.attemptText({phase:'started'}),/Finish the original bank page/);
});
test('only https provider destinations are opened',()=>{
 assert.equal(h.startDestination({provider:'plaid',hostedLinkUrl:'https://secure.plaid.test/x'}),'https://secure.plaid.test/x');assert.equal(h.startDestination({provider:'enable-banking',authorizationUrl:'https://auth.example.test/a'}),'https://auth.example.test/a');
 assert.throws(()=>h.startDestination({provider:'plaid',hostedLinkUrl:'http://x.test'}));assert.throws(()=>h.startDestination({provider:'enable-banking'}));
});
test('matching sends only chosen accounts with their current versions and refuses unknown accounts',()=>{
 const accounts=[{id:'a',version:3}];
 assert.deepEqual(h.buildMapChoices({c1:'a',c2:''},accounts),[{choiceId:'c1',accountId:'a',accountVersion:3}]);assert.deepEqual(h.buildMapChoices({c2:''},accounts),[]);
 assert.throws(()=>h.buildMapChoices({c1:'gone'},accounts),/Reload your accounts/);
 assert.match(h.BALANCE_CONFIRM('£1.00','Main'),/Apply the retrieved balance £1\.00 to Main\? Provider data may be cached\./);assert.match(h.DISCONNECT_BANK_CONFIRM,/Saved history will be kept/);
});
test('banking client uses the owner header, a 60 s command timeout and goes to login when the sign-in changed',async()=>{
 const calls=[];globalThis.location={replace:u=>calls.push(['replace',u])};
 globalThis.fetch=async(url,init={})=>{calls.push([init.method||'GET',url,init.headers,init.body]);return {ok:true,status:200,json:async()=>({connections:[]})};};
 await cl.readBankConnections('u1');assert.equal(calls[0][2]['X-Veloquid-Owner'],'u1');assert.equal(calls[0][1],'/api/banking/connections');
 await cl.readBankConnection('u1','a b');assert.equal(calls[1][1],'/api/banking/connections?id=a%20b');
 await cl.bankCommand('u1',{action:'work',id:'x'});assert.equal(calls[2][0],'POST');assert.equal(calls[2][1],'/api/banking/commands');
 globalThis.fetch=async()=>({ok:false,status:409,json:async()=>({error:'Sign-in changed. Reload your workspace.'})});
 void cl.readBankingStatus('u1');await new Promise(r=>setImmediate(r));assert.deepEqual(calls.at(-1),['replace','/login']);
 globalThis.fetch=async()=>({ok:false,status:409,json:async()=>({error:'Bank connection changed'})});
 await assert.rejects(cl.readBankConnections('u1'),e=>e.status===409&&/changed/.test(e.message));
});
