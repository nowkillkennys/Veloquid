import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';import {loadTs} from './helpers/load-ts.mjs';
process.env.VELOQUID_DATA_KEY=randomBytes(32).toString('base64');process.env.VELOQUID_ORIGIN='http://127.0.0.1:13033';process.env.VELOQUID_LOCAL_DEMO='true';
const {captureMonzoReturn,decodeMonzoReturn}=loadTs('lib/server/monzo/return.ts');
test('public callback encrypts bounded return and cleans query without exchanging',()=>{
 const state='s'.repeat(43),result=captureMonzoReturn(new Request('http://127.0.0.1:13033/api/monzo/callback?state='+state+'&code=synthetic-code'));
 assert.equal(result.status,303);assert.equal(result.headers.get('location'),'http://127.0.0.1:13033/monzo/return');const cookie=result.headers.get('set-cookie');assert.match(cookie,/HttpOnly/i);assert.match(cookie,/SameSite=Strict/i);assert.equal(cookie.includes('synthetic-code'),false);
 const value=cookie.split(';')[0].split('=')[1];assert.equal(decodeMonzoReturn(value).code,'synthetic-code');assert.throws(()=>decodeMonzoReturn(value.slice(0,-5)));
});
test('duplicate, ambiguous, missing and unbounded callback fields fail closed',()=>{
 for(const query of ['state=x&code=x','state='+'s'.repeat(43)+'&code=a&code=b','state='+'s'.repeat(43)+'&code=a&error=access_denied','state='+'s'.repeat(43)+'&code='+ 'a'.repeat(1025),'state='+'s'.repeat(43)+'&error_description=secret'])assert.throws(()=>captureMonzoReturn(new Request('http://127.0.0.1:13033/api/monzo/callback?'+query)));
});
