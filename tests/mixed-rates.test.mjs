import test from 'node:test';import assert from 'node:assert/strict';import {loadTs} from './helpers/load-ts.mjs';
const {compareMixedDebt,simulateCards}=loadTs('lib/insights/mixed-rates.ts');
const bucket=(extra={})=>({id:'purchase',kind:'purchase',balanceMinor:'10000',annualRateBps:3650,priority:1,...extra});
const input=(extra={})=>({balanceMinor:'10000',paymentMinor:'10000',startMonth:'2027-01',components:[bucket()],...extra});
test('mid-month promotion expiry prorates days and reverts without assuming zero',()=>{
 const r=compareMixedDebt(input({paymentMinor:'20000',components:[bucket({promoRateBps:0,promoEndsOn:'2027-01-15'})]}));
 assert.equal(r.baseline.interestMinor,'160');assert.equal(r.baseline.months,1);
 assert.throws(()=>compareMixedDebt(input({components:[bucket({promoRateBps:0})]})));
 assert.throws(()=>compareMixedDebt(input({components:[bucket({promoEndsOn:'2027-01-15'})]})));
 assert.throws(()=>compareMixedDebt(input({components:[bucket({promoRateBps:0,promoEndsOn:'2027-02-30'})]})));
});
test('split must match saved total and priorities are explicit and unique',()=>{
 assert.throws(()=>compareMixedDebt(input({components:[bucket({balanceMinor:'9999'})]})));
 assert.throws(()=>compareMixedDebt(input({components:[bucket({balanceMinor:'5000'}),bucket({id:'cash',balanceMinor:'5000'})]})));
 assert.throws(()=>compareMixedDebt(input({components:[bucket({annualRateBps:undefined})]})));
});
test('highest current rate is paid before 0% and leftover promotional balance is disclosed',()=>{
 const r=compareMixedDebt(input({balanceMinor:'20000',paymentMinor:'10000',components:[bucket({id:'cash',kind:'cash'}),bucket({id:'transfer',kind:'balance_transfer',priority:2,promoRateBps:0,promoEndsOn:'2027-01-31'})]}));
 assert.equal(r.baseline.promotions[0].remainingAtMonthEndMinor,'10000');
 assert.equal(r.extra25.promotions[0].remainingAtMonthEndMinor,'7810');
 assert.equal(BigInt(r.baseline.paidMinor),20000n+BigInt(r.baseline.interestMinor));
});
test('leap year daily convention and expired offers are handled',()=>{
 const r=compareMixedDebt(input({startMonth:'2028-02',paymentMinor:'20000'}));assert.equal(r.baseline.interestMinor,'289');
 const expired=compareMixedDebt(input({paymentMinor:'20000',components:[bucket({promoRateBps:0,promoEndsOn:'2026-12-31'})]}));assert.equal(expired.baseline.interestMinor,'310');
});
test('mixed portfolio keeps budget fixed and simulates promotional changes',()=>{
 const r=simulateCards([{id:'a',balanceMinor:'10000',annualRateBps:0,paymentMinor:'1000',components:[bucket({promoRateBps:0,promoEndsOn:'2027-01-31'})]},{id:'b',balanceMinor:'10000',annualRateBps:1200,paymentMinor:'1000'}],'5000','2027-01','avalanche');assert.equal(r.status,'paid');assert.equal(BigInt(r.paidMinor),20000n+BigInt(r.interestMinor));
});
test('avalanche reallocates extra to another card after the high-rate split clears',()=>{
 const r=simulateCards([{id:'a',balanceMinor:'100100',annualRateBps:0,paymentMinor:'0',components:[bucket({id:'high',balanceMinor:'100',annualRateBps:5000}),bucket({id:'zero',balanceMinor:'100000',annualRateBps:0,promoRateBps:0,promoEndsOn:'2027-01-31',priority:2})]},{id:'b',balanceMinor:'100000',annualRateBps:2000,paymentMinor:'0'}],'50000','2027-01','avalanche');
 assert.equal(r.promotions[0].remainingAtMonthEndMinor,'100000');
});
