import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {compareDebt,comparePortfolio,planSavings}=loadTs('lib/insights/calculations.ts');
const debt=(extra={})=>({balanceMinor:'10000',annualRateBps:0,paymentMinor:'3000',startMonth:'2026-12',...extra});
test('zero APR, extra payments and final partial payments are exact',()=>{
  const r=compareDebt(debt());assert.equal(r.baseline.months,4);assert.equal(r.baseline.endMonth,'2027-03');assert.equal(r.baseline.interestMinor,'0');assert.equal(r.baseline.paidMinor,'10000');assert.equal(r.extra25.months,2);assert.equal(r.extra50.months,2);
  assert.equal(compareDebt(debt({annualRateBps:1200,paymentMinor:'20000'})).baseline.interestMinor,'100');
  assert.equal(compareDebt(debt({balanceMinor:'50',annualRateBps:1200,paymentMinor:'100'})).baseline.interestMinor,'1');
});
test('unknown APRs and malformed financial inputs never become zero',()=>{
  for(const changes of [{annualRateBps:undefined},{annualRateBps:null},{annualRateBps:'34.5'},{annualRateBps:-1},{annualRateBps:1.5},{balanceMinor:'-1'},{balanceMinor:'01'},{paymentMinor:'1.20'},{startMonth:'2026-13'},{extra:true}])assert.throws(()=>compareDebt(debt(changes)));
});
test('non-amortising, horizon and empty debt results are explicit',()=>{
  assert.equal(compareDebt(debt({annualRateBps:1200,paymentMinor:'100'})).baseline.status,'non_amortising');
  assert.equal(compareDebt(debt({paymentMinor:'0'})).baseline.status,'non_amortising');
  assert.equal(compareDebt(debt({balanceMinor:'999999',paymentMinor:'1'})).baseline.status,'horizon_exceeded');
  assert.equal(compareDebt(debt({balanceMinor:'0'})).baseline.months,0);
});
test('portfolio conserves budget and principal and orders ties deterministically',()=>{
  const input={startMonth:'2026-12',totalPaymentMinor:'6000',debts:[{id:'b',balanceMinor:'10000',annualRateBps:1200,paymentMinor:'1000'},{id:'a',balanceMinor:'5000',annualRateBps:3450,paymentMinor:'1000'}]};
  const r=comparePortfolio(input);for(const result of Object.values(r)){assert.equal(result.status,'paid');assert.equal(BigInt(result.paidMinor),15000n+BigInt(result.interestMinor));}
  assert.ok(BigInt(r.avalanche.interestMinor)<=BigInt(r.snowball.interestMinor));
  assert.deepEqual(comparePortfolio({...input,debts:[...input.debts].reverse()}),r);
  assert.throws(()=>comparePortfolio({...input,totalPaymentMinor:'1999'}));
  assert.throws(()=>comparePortfolio({...input,debts:[input.debts[0],input.debts[0]]}));
});
test('multi-card strategy difference and last-month released floors are calculated',()=>{
  const input={startMonth:'2026-12',totalPaymentMinor:'10000',debts:[{id:'a',balanceMinor:'100000',annualRateBps:3450,paymentMinor:'1000'},{id:'b',balanceMinor:'10000',annualRateBps:0,paymentMinor:'1000'}]};
  const r=comparePortfolio(input);assert.ok(BigInt(r.avalanche.interestMinor)<BigInt(r.snowball.interestMinor));
  const single=comparePortfolio({...input,totalPaymentMinor:'200000'});assert.equal(single.avalanche.months,1);assert.equal(single.avalanche.interestMinor,'2875');assert.equal(single.avalanche.paidMinor,'112875');
});
test('savings use contribution arithmetic, never borrowing APR',()=>{
  const input={availableMinor:'0',targetMinor:'10001',contributionMinor:'2500',startMonth:'2026-12'};
  assert.equal(planSavings(input).months,5);assert.equal(planSavings({...input,availableMinor:'10001'}).months,0);assert.equal(planSavings({...input,contributionMinor:'0'}).status,'unreachable');assert.throws(()=>planSavings({...input,annualRateBps:3450}));
  assert.throws(()=>compareDebt(debt({startMonth:'9999-12'})));
});
test('portfolio can recover after a growing first month as a high-rate balance falls',()=>{
 const r=comparePortfolio({startMonth:'2026-12',totalPaymentMinor:'15000',debts:[{id:'high',balanceMinor:'10000',annualRateBps:100000,paymentMinor:'15000'},{id:'low',balanceMinor:'1000000',annualRateBps:1200,paymentMinor:'0'}]});
 assert.equal(r.avalanche.status,'paid');assert.ok(r.avalanche.months<600);
});
