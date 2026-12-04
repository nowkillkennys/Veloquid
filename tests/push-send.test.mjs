import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadTs} from './helpers/load-ts.mjs';
const sent=[],recorded=[];let behaviour=()=>{},subs=[];
const webpush={sendNotification:async(sub,payload,options)=>{sent.push({sub,payload,options});return behaviour(sub);}};
const send=loadTs('lib/server/push/send.ts',{
 'web-push':webpush,
 'lib/server/db.ts':{forOwner:async(o,f)=>f({})},
 'lib/server/preference-storage.ts':{loadPreferences:async()=>({data:{}})},
 'lib/server/push/config.ts':{pushConfigured:()=>true,readVapidPrivateKey:async()=>'k'.repeat(43),vapidPublicKey:()=>'P'.repeat(87),vapidSubject:()=>'https://veloquid.example'},
 'lib/server/push/storage.ts':{pushSchemaReady:async()=>true,loadSubscriptions:async()=>subs,recordResult:async(c,o,id,outcome)=>{recorded.push([id,outcome]);}},
});
const owner='11111111-1111-4111-8111-111111111111';
const reset=()=>{sent.length=0;recorded.length=0;behaviour=()=>{};subs=[{id:'a',endpoint:'https://web.push.apple.com/a',p256dh:'x',auth:'y'},{id:'b',endpoint:'https://fcm.googleapis.com/b',p256dh:'x',auth:'y'}];};
test('typeAllowed honours master switch, billReminders and per-type switches (default on)',()=>{
 const {typeAllowed:t}=send;
 assert.equal(t(undefined,'transactions'),false);
 assert.equal(t({notifications:false,billReminders:true},'transactions'),false);
 assert.equal(t({notifications:true},'transactions'),true);
 assert.equal(t({notifications:true,pushTypes:{transactions:false}},'transactions'),false);
 assert.equal(t({notifications:true,pushTypes:{transactions:false}},'budgets'),true);
 assert.equal(t({notifications:true,billReminders:false},'bills'),false);
 assert.equal(t({notifications:true,billReminders:false},'payday'),false);
 assert.equal(t({notifications:true,billReminders:true},'bills'),true);
 assert.equal(t({notifications:true,billReminders:true,pushTypes:{payday:false}},'payday'),false);
 assert.equal(t({notifications:true,billReminders:false},'budgets'),true);
});
test('notify respects preferences and skips delivery when disallowed',async()=>{
 reset();
 assert.equal(await send.notify(owner,'transactions',{title:'t',body:'b',route:'#dashboard'},{notifications:false}),false);
 assert.equal(sent.length,0);
 assert.equal(await send.notify(owner,'transactions',{title:'t',body:'b',route:'#dashboard'},{notifications:true}),true);
 assert.equal(sent.length,2);
});
test('deliver sends only title/body/route/tag and VAPID details, per device',async()=>{
 reset();
 const r=await send.deliver(owner,{title:'Veloquid',body:'£12.30 at Tesco',route:'#transactions',tag:'transactions'});
 assert.deepEqual(r,{sent:2,gone:0,failed:0});
 assert.deepEqual(Object.keys(JSON.parse(sent[0].payload)).sort(),['body','route','tag','title']);
 assert.equal(sent[0].options.vapidDetails.subject,'https://veloquid.example');
 assert.deepEqual(recorded.sort(),[['a','ok'],['b','ok']]);
});
test('404 and 410 delete the subscription; other errors count as failures',async()=>{
 reset();
 behaviour=(s)=>{if(s.endpoint.includes('apple'))throw Object.assign(new Error('gone'),{statusCode:410});throw Object.assign(new Error('x'),{statusCode:500});};
 let r=await send.deliver(owner,{title:'t',body:'b',route:'#dashboard'});
 assert.deepEqual(r,{sent:0,gone:1,failed:1});
 assert.deepEqual(recorded.sort(),[['a','gone'],['b','failed']]);
 reset();behaviour=()=>{throw Object.assign(new Error('nf'),{statusCode:404});};
 r=await send.deliver(owner,{title:'t',body:'b',route:'#dashboard'});
 assert.equal(r.gone,2);assert.deepEqual(recorded.map(x=>x[1]),['gone','gone']);
});
test('route whitelist matches the service worker and is hash-only',()=>{
 const sw=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
 const listed=JSON.parse(/const ROUTES = (\[.*?\]);/.exec(sw)[1]);
 assert.deepEqual([...send.PUSH_ROUTES],listed);
 for(const r of send.PUSH_ROUTES)assert.match(r,/^#[a-z]+$/);
});
