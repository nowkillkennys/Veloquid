import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {poundsFromMinor,buildAccountUpdate,percentToBps}=loadTs('lib/client/account-update.ts');
const card={id:'a1',version:3,name:'Capital One',provider:'Capital One',kind:'credit_card',balanceMinor:'25000',signedMinor:'-25000',included:true,limitMinor:'100000',paymentMinor:'2500',due:'2026-12-18',displayType:'Credit card'};
const rates=[{kind:'purchase',annualRateBps:3034}];
test('poundsFromMinor',()=>{
  assert.equal(poundsFromMinor('25000'),'250.00'); assert.equal(poundsFromMinor('5'),'0.05'); assert.equal(poundsFromMinor(null),null);
});
test('buildAccountUpdate full',()=>{
  assert.deepEqual(buildAccountUpdate(card,rates,'Statement Nov 2026'),{action:'account.update',id:'a1',version:3,account:{name:'Capital One',provider:'Capital One',kind:'credit_card',balance:'250.00',included:true,limit:'1000.00',payment:'25.00',due:'2026-12-18',displayType:'Credit card',rates,ratesSource:'Statement Nov 2026'}});
});
test('buildAccountUpdate omits absent fields',()=>{
  const {limitMinor,paymentMinor,due,displayType,...bare}=card;
  const u=buildAccountUpdate(bare,rates);
  for(const k of ['limit','payment','due','displayType','ratesSource']) assert.equal(k in u.account,false,k);
  assert.deepEqual(u.account.rates,rates);
});
test('percentToBps',()=>{
  assert.equal(percentToBps('30.34'),3034); assert.equal(percentToBps('30.340'),3034); assert.equal(percentToBps('0'),0); assert.equal(percentToBps('2.75'),275); assert.equal(percentToBps('29.9'),2990);
  assert.throws(()=>percentToBps('30.345'),/2 decimal places/); assert.throws(()=>percentToBps('abc'));
});
