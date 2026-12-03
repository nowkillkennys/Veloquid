import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {checkRates,checkRatesSource,percent,describeRate,RateInputError}=loadTs('lib/domain/account-rates.ts');
test('percent formatting',()=>{
  assert.equal(percent(2990),'29.9%'); assert.equal(percent(0),'0%'); assert.equal(percent(1234),'12.34%'); assert.equal(percent(3000),'30%');
});
test('valid rates normalise',()=>{
  const r=checkRates([
    {kind:'purchase',annualRateBps:2990},
    {kind:'cash',annualRateBps:3990,feeBps:300,feeMinMinor:'500'},
    {kind:'balance_transfer',annualRateBps:2990,promoRateBps:0,promoEndsOn:'2027-03-01',feeBps:300,label:'  Intro offer '},
  ]);
  assert.deepEqual(r[2],{kind:'balance_transfer',annualRateBps:2990,promoRateBps:0,promoEndsOn:'2027-03-01',feeBps:300,label:'Intro offer'});
  assert.equal(r.length,3);
});
test('rejects bad input',()=>{
  const bad=[
    'x', [{kind:'purchase'}], [{kind:'nope',annualRateBps:1}], [{kind:'purchase',annualRateBps:-1}], [{kind:'purchase',annualRateBps:100001}],
    [{kind:'purchase',annualRateBps:1.5}], [{kind:'purchase',annualRateBps:1,promoRateBps:0}], [{kind:'purchase',annualRateBps:1,promoEndsOn:'2027-02-30',promoRateBps:0}],
    [{kind:'purchase',annualRateBps:1,feeMinMinor:'500'}], [{kind:'purchase',annualRateBps:1,feeBps:10001}], [{kind:'purchase',annualRateBps:1,feeBps:1,feeMinMinor:'1.5'}],
    [{kind:'purchase',annualRateBps:1},{kind:'purchase',annualRateBps:2}], [{kind:'purchase',annualRateBps:1,extra:1}],
    [{kind:'purchase',annualRateBps:1,label:'x'.repeat(41)}], Array.from({length:7},(_,i)=>({kind:'other',annualRateBps:i})),
  ];
  for(const b of bad)assert.throws(()=>checkRates(b),RateInputError,JSON.stringify(b).slice(0,80));
  assert.deepEqual(checkRates([]),[]);
});
test('source text',()=>{
  assert.equal(checkRatesSource(undefined),undefined); assert.equal(checkRatesSource(''),undefined);
  assert.equal(checkRatesSource(' Capital One statement Nov 2026 '),'Capital One statement Nov 2026');
  assert.throws(()=>checkRatesSource('x'.repeat(81)),RateInputError);
});
test('describe',()=>{
  assert.equal(describeRate({kind:'purchase',annualRateBps:2990}),'Purchases 29.9%');
  assert.equal(describeRate({kind:'balance_transfer',annualRateBps:2990,promoRateBps:0,promoEndsOn:'2027-03-01',feeBps:300,feeMinMinor:'500'}),'Balance transfers 0% until 1 Mar 2027, then 29.9% · 3% fee (min £5.00)');
  assert.equal(describeRate({kind:'other',annualRateBps:1990,label:'Plan B'}),'Plan B 19.9%');
});
test('fee-only lines',()=>{
  assert.equal(describeRate({kind:'other',label:'Non-sterling transactions',feeBps:275}),'Non-sterling transactions · 2.75% fee');
  assert.equal(describeRate({kind:'other',label:'Cash fee',feeBps:300,feeMinMinor:'500'}),'Cash fee · 3% fee (min £5.00)');
  assert.deepEqual(checkRates([{kind:'other',label:'Non-sterling transactions',feeBps:275}]),[{kind:'other',label:'Non-sterling transactions',feeBps:275}]);
  assert.throws(()=>checkRates([{kind:'other',feeBps:275}]),RateInputError);
  assert.throws(()=>checkRates([{kind:'purchase',feeBps:300}]),RateInputError);
  assert.throws(()=>checkRates([{kind:'other',label:'Fee',feeBps:275,promoRateBps:0,promoEndsOn:'2027-03-01'}]),RateInputError);
});
test('blank source is absent',()=>{
  assert.equal(checkRatesSource('   '),undefined);
});
