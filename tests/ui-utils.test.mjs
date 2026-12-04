import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {cn}=loadTs('lib/utils.ts');
test('cn merges and de-duplicates Tailwind classes',()=>{
  assert.equal(cn('px-2 py-1','px-4'),'py-1 px-4');
  assert.equal(cn('text-sm',false&&'hidden',undefined,'font-semibold'),'text-sm font-semibold');
});
