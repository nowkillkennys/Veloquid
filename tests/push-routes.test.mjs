import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {loadTs} from './helpers/load-ts.mjs';
process.env.VELOQUID_ORIGIN='https://veloquid.example';process.env.VELOQUID_PUSH_ENABLED='true';process.env.VELOQUID_VAPID_PUBLIC_KEY='P'.repeat(87);
process.env.VELOQUID_COMMAND_KEY=randomBytes(32).toString('hex');
const owner='11111111-1111-4111-8111-111111111111',saved=[],removed=[];let delivered={sent:1,gone:0,failed:0};
const overrides={
 'lib/server/auth.ts':{requireUser:async()=>({id:owner})},
 'lib/server/db.ts':{forOwner:async(o,f)=>f({})},
 'lib/server/push/storage.ts':{pushSchemaReady:async()=>true,saveSubscription:async(c,o,s)=>{saved.push(s);return '22222222-2222-4222-8222-222222222222';},removeByEndpoint:async(c,o,e)=>{removed.push(e);return 1;},removeById:async(c,o,i)=>{removed.push(i);return 1;},listDevices:async()=>[]},
 'lib/server/push/send.ts':{deliver:async()=>delivered},
};
const sub=loadTs('app/api/push/subscribe/route.ts',overrides),unsub=loadTs('app/api/push/unsubscribe/route.ts',overrides),test_=loadTs('app/api/push/test/route.ts',overrides),status=loadTs('app/api/push/status/route.ts',overrides);
const req=(body,{origin='https://veloquid.example',ownerHeader=owner,type='application/json'}={})=>new Request('https://veloquid.example/api/push/x',{method:'POST',headers:{origin,'content-type':type,'x-veloquid-owner':ownerHeader},body:JSON.stringify(body)});
const keys=()=>({p256dh:randomBytes(65).toString('base64url'),auth:randomBytes(16).toString('base64url')});
const good={endpoint:'https://web.push.apple.com/abc',keys:keys()};
test('subscribe: 403 for a foreign origin, 409 for a different owner, 415 for non-JSON',async()=>{
 assert.equal((await sub.POST(req(good,{origin:'https://evil.example'}))).status,403);
 assert.equal((await sub.POST(req(good,{ownerHeader:'33333333-3333-4333-8333-333333333333'}))).status,409);
 assert.equal((await sub.POST(req(good,{type:'text/plain'}))).status,415);
 assert.equal(saved.length,0);
});
test('subscribe: 400 for a bad host or extra fields, 200 and sealed save for a valid one',async()=>{
 assert.equal((await sub.POST(req({...good,endpoint:'https://evil.example/x'}))).status,400);
 assert.equal((await sub.POST(req({...good,endpoint:'http://web.push.apple.com/x'}))).status,400);
 assert.equal((await sub.POST(req({...good,extra:1}))).status,400);
 assert.equal(saved.length,0);
 const ok=await sub.POST(req(good));assert.equal(ok.status,200);assert.equal(saved.length,1);assert.equal(saved[0].endpoint,good.endpoint);
 assert.ok(!JSON.stringify(await ok.json()).includes('abc'),'response never echoes the endpoint');
});
test('unsubscribe: endpoint (allow-listed) or id only',async()=>{
 assert.equal((await unsub.POST(req({endpoint:'https://evil.example/x'}))).status,400);
 assert.equal((await unsub.POST(req({id:'nope'}))).status,400);
 assert.equal((await unsub.POST(req({id:'22222222-2222-4222-8222-222222222222',endpoint:good.endpoint}))).status,400);
 assert.equal((await unsub.POST(req({endpoint:good.endpoint}))).status,200);
 assert.equal((await unsub.POST(req({id:'22222222-2222-4222-8222-222222222222'}))).status,200);
 assert.equal((await unsub.POST(req({endpoint:good.endpoint},{origin:'https://evil.example'}))).status,403);
});
test('test: 400 bad host, 429 on a repeat within 10 seconds, 410 when the device is gone',async()=>{
 assert.equal((await test_.POST(req({endpoint:'https://evil.example/x'}))).status,400);
 assert.equal((await test_.POST(req({endpoint:good.endpoint}))).status,200);
 assert.equal((await test_.POST(req({endpoint:good.endpoint}))).status,429);
});
test('test: unreachable device reports 502 and a gone one 410',async()=>{
 const fresh=loadTs('app/api/push/test/route.ts',overrides);
 delivered={sent:0,gone:0,failed:1};assert.equal((await fresh.POST(req({endpoint:good.endpoint}))).status,502);
 const again=loadTs('app/api/push/test/route.ts',overrides);
 delivered={sent:0,gone:1,failed:0};assert.equal((await again.POST(req({endpoint:good.endpoint}))).status,410);
});
test('status: not configured without push env, and unauthenticated owner mismatch is refused',async()=>{
 const ok=await status.GET(new Request('https://veloquid.example/api/push/status',{headers:{'x-veloquid-owner':owner}}));
 assert.equal(ok.status,200);assert.equal((await ok.json()).configured,true);
 assert.equal((await status.GET(new Request('https://veloquid.example/api/push/status',{headers:{'x-veloquid-owner':'33333333-3333-4333-8333-333333333333'}}))).status,409);
 delete process.env.VELOQUID_PUSH_ENABLED;
 assert.deepEqual(await (await status.GET(new Request('https://veloquid.example/api/push/status',{headers:{'x-veloquid-owner':owner}}))).json(),{configured:false});
 assert.equal((await sub.POST(req(good))).status,409,'writes refuse when push is not configured');
 process.env.VELOQUID_PUSH_ENABLED='true';
});
