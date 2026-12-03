import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {headersFor}=loadTs('components/shell/use-workspace-data.ts');
test('background refreshes send the background header so idle expiry is not extended',()=>{
  assert.deepEqual({...headersFor('u1',true)},{'X-Veloquid-Owner':'u1','X-Veloquid-Background':'true'});
});
test('initial loads and explicit reloads omit the background header',()=>{
  assert.deepEqual({...headersFor('u1',false)},{'X-Veloquid-Owner':'u1'});
});
