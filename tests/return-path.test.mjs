import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {backQuery,returnTarget}=loadTs('lib/auth/return-path.ts');
test('return path stays inside /accounts with a bounded query and fragment',()=>{
 assert.equal(backQuery({transaction:'b8899153-1928-4209-81f6-e5a1cd56b204'}),'transaction=b8899153-1928-4209-81f6-e5a1cd56b204');
 const enc=backQuery({next:'https://evil.example/x'});assert.ok(!/[/:]/.test(enc),'raw slashes/colons never pass');assert.ok(returnTarget(enc,'',false).startsWith('/accounts?'),'still only ever /accounts');
 assert.equal(backQuery({back:'x=1'}),'','back itself is never nested');
 assert.equal(returnTarget('account=abc','#accountdetail',false),'/accounts?account=abc#accountdetail');
 assert.equal(returnTarget('//evil.example','#x',false),'/accounts#x');
 assert.equal(returnTarget('','#bad"hash',false),'/accounts');
 assert.equal(returnTarget('','',true),'/accounts#monzodirect');
});
