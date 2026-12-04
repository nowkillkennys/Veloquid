import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {loadTs} from './helpers/load-ts.mjs';
const {allowedEndpoint,subscriptionSchema}=loadTs('lib/server/push/endpoint.ts');
test('allow-list accepts only the known push services over https',()=>{
 for(const ok of ['https://web.push.apple.com/QAbc123','https://fcm.googleapis.com/fcm/send/abc','https://updates.push.services.mozilla.com/wpush/v2/abc','https://wns2-par02p.notify.windows.com/w/?token=x','https://a.b.notify.windows.com/x'])assert.equal(allowedEndpoint(ok),true,ok);
});
test('lookalike hosts, http, credentials, ports, fragments and junk are rejected',()=>{
 for(const bad of ['http://web.push.apple.com/x','https://web.push.apple.com.evil.example/x','https://evilweb.push.apple.com/x','https://push.apple.com/x','https://fcm.googleapis.com.evil.com/x','https://notify.windows.com/x','https://evilnotify.windows.com/x','https://x.notify.windows.com.evil.com/x','https://user:pw@web.push.apple.com/x','https://web.push.apple.com:8443/x','https://web.push.apple.com/x#f','https://127.0.0.1/x','https://localhost/x','javascript:alert(1)','not a url','','ftp://web.push.apple.com/x'])assert.equal(allowedEndpoint(bad),false,bad);
});
const b64=(n)=>randomBytes(n).toString('base64url');
const good=()=>({endpoint:'https://web.push.apple.com/abc',keys:{p256dh:b64(65),auth:b64(16)}});
test('subscriptionSchema is strict and checks key lengths',()=>{
 assert.equal(subscriptionSchema.safeParse(good()).success,true);
 assert.equal(subscriptionSchema.safeParse({...good(),expirationTime:null}).success,true);
 assert.equal(subscriptionSchema.safeParse({...good(),extra:1}).success,false);
 assert.equal(subscriptionSchema.safeParse({...good(),keys:{...good().keys,extra:'x'}}).success,false);
 assert.equal(subscriptionSchema.safeParse({...good(),endpoint:'https://evil.example/x'}).success,false);
 assert.equal(subscriptionSchema.safeParse({...good(),keys:{p256dh:b64(64),auth:b64(16)}}).success,false);
 assert.equal(subscriptionSchema.safeParse({...good(),keys:{p256dh:b64(65),auth:b64(15)}}).success,false);
 assert.equal(subscriptionSchema.safeParse({...good(),endpoint:'https://web.push.apple.com/'+'a'.repeat(1100)}).success,false);
 assert.equal(subscriptionSchema.safeParse({endpoint:good().endpoint}).success,false);
});
