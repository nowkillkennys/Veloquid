import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const d=loadTs('lib/insights/debt.ts');
const server=loadTs('lib/insights/calculations.ts');
const acct=(o={})=>({id:'a',name:'Card',kind:'credit_card',balanceMinor:'100000',paymentMinor:'5000',rates:[{kind:'purchase',annualRateBps:2400}],...o});

test('monthly interest is balance x APR/12 rounded to pennies exactly as the server does',()=>{
  assert.equal(d.monthlyInterest(100000n,2400),2000n);
  assert.equal(d.monthlyInterest(7500n,2400),150n);
  assert.equal(d.monthlyInterest(5150n,2400),103n);
  assert.equal(d.monthlyInterest(0n,2400),0n);
});
test('simple payoff matches the server compareDebt baseline',()=>{
  for(const [balance,bps,payment] of [['100000',2400,'5000'],['250050',3450,'9999'],['10000',0,'2500'],['100000',2400,'2000'],['99999',1999,'1']]){
    const mine=d.payoff({balanceMinor:balance,annualRateBps:bps,paymentMinor:payment,startMonth:'2026-12'});
    const theirs=server.compareDebt({balanceMinor:balance,annualRateBps:bps,paymentMinor:payment,startMonth:'2026-12'}).baseline;
    for(const key of ['status','months','endMonth','interestMinor','paidMinor'])assert.equal(mine[key],theirs[key],`${balance}/${bps}/${payment} ${key}`);
  }
});
test('zero interest clears in whole payments; payment not covering interest never clears',()=>{
  const z=d.payoff({balanceMinor:'10000',annualRateBps:0,paymentMinor:'2500',startMonth:'2026-12'});
  assert.deepEqual([z.status,z.months,z.endMonth,z.interestMinor,z.paidMinor],['paid',4,'2027-03','0','10000']);
  assert.equal(d.payoff({balanceMinor:'100000',annualRateBps:2400,paymentMinor:'2000',startMonth:'2026-12'}).status,'non_amortising');
  assert.equal(d.payoff({balanceMinor:'100',annualRateBps:0,paymentMinor:'0',startMonth:'2026-12'}).status,'non_amortising');
  assert.equal(d.payoff({balanceMinor:'0',annualRateBps:2400,paymentMinor:'0',startMonth:'2026-12'}).months,0);
});
test('a saved promotional rate applies to months ending on or before its end date',()=>{
  const r=d.payoff({balanceMinor:'10000',annualRateBps:2400,promoRateBps:0,promoEndsOn:'2027-01-15',paymentMinor:'2500',startMonth:'2026-12'});
  assert.deepEqual([r.status,r.months,r.endMonth,r.interestMinor,r.paidMinor],['paid',5,'2027-04','314','10314']);
  assert.equal(d.rateForMonth({annualRateBps:2400,promoRateBps:0,promoEndsOn:'2027-01-31'},'2027-01'),0);
  assert.equal(d.rateForMonth({annualRateBps:2400,promoRateBps:0,promoEndsOn:'2027-01-30'},'2027-01'),2400);
});
test('horizon is 600 months and calendar month keys roll over years',()=>{
  assert.equal(d.monthKey('2026-12',0),'2026-12');assert.equal(d.monthKey('2026-12',1),'2027-01');assert.equal(d.monthKey('2026-11',13),'2027-12');
  const long=d.payoff({balanceMinor:'100000000',annualRateBps:100,paymentMinor:'84000',startMonth:'2026-12'});
  assert.equal(long.status,'horizon_exceeded');
});
test('pounds parse exactly with at most two decimals',()=>{
  assert.equal(d.poundsToMinor('12.3'),'1230');assert.equal(d.poundsToMinor('0'),'0');assert.equal(d.poundsToMinor(' 150 '),'15000');
  for(const bad of ['','-1','1.234','abc','1e3','£5','123456789'])assert.equal(d.poundsToMinor(bad),null,bad);
});
test('debt accounts are owed cards, loans, mortgages and catalogue credit only',()=>{
  const list=[acct({id:'1'}),acct({id:'2',kind:'loan'}),acct({id:'3',kind:'current'}),acct({id:'4',balanceMinor:'0'}),acct({id:'5',kind:'catalogue'}),acct({id:'6',kind:'mortgage'})];
  assert.deepEqual(d.debtAccounts(list).map(a=>a.id),['1','2','5','6']);
});
test('planner rate prefers purchases and never assumes a missing rate',()=>{
  assert.equal(d.plannerRate({rates:undefined}),null);
  assert.equal(d.plannerRate({rates:[{kind:'other',label:'Fee only',feeBps:100}]}),null);
  assert.equal(d.plannerRate({rates:[{kind:'cash',annualRateBps:3000},{kind:'purchase',annualRateBps:2000}]}).annualRateBps,2000);
  assert.equal(d.plannerRate({rates:[{kind:'cash',annualRateBps:3000}]}).label,'Cash withdrawals');
  const promo=d.plannerRate({rates:[{kind:'purchase',annualRateBps:2000,promoRateBps:0,promoEndsOn:'2027-03-01'}]});
  assert.deepEqual([promo.promoRateBps,promo.promoEndsOn],[0,'2027-03-01']);
  const none=d.estimateDebt(acct({rates:[]}),'5000','2026-12');
  assert.deepEqual([none.rate,none.result,none.interestNowMinor],[null,null,null]);
});
test('estimateDebt reports interest this month and the payoff',()=>{
  const e=d.estimateDebt(acct(),'50000','2026-12');
  assert.equal(e.interestNowMinor,'2000');assert.equal(e.result.status,'paid');assert.equal(e.result.months,3);
});
test('cheapest card is the lowest total interest, ignoring unpayable or unrated ones',()=>{
  const cheap=d.estimateDebt(acct({id:'cheap',rates:[{kind:'purchase',annualRateBps:1200}]}),'10000','2026-12');
  const dear=d.estimateDebt(acct({id:'dear',rates:[{kind:'purchase',annualRateBps:3400}]}),'10000','2026-12');
  const stuck=d.estimateDebt(acct({id:'stuck',rates:[{kind:'purchase',annualRateBps:3400}]}),'100','2026-12');
  const unrated=d.estimateDebt(acct({id:'none',rates:[]}),'10000','2026-12');
  assert.equal(d.cheapestId([dear,stuck,unrated,cheap].map(x=>({id:x.id,result:x.result}))),'cheap');
  assert.equal(d.cheapestId([stuck,unrated].map(x=>({id:x.id,result:x.result}))),null);
});
