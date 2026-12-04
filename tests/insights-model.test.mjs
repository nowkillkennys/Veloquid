import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const m=loadTs('lib/insights/model.ts');
const apr=loadTs('lib/insights/apr-suggestion.ts');
const account={id:'11111111-1111-4111-8111-111111111111',name:'Card',kind:'credit_card',version:3,balanceMinor:'100000',paymentMinor:'2500',limitMinor:null,due:null};
const simple=(o={})=>({...m.blankDraft(),apr:'34.5',source:'Statement',checked:true,...o});

test('amounts and rates are exact and bounded like the legacy form',()=>{
  assert.equal(m.poundsToPennies('75'),'7500');assert.equal(m.poundsToPennies('0.5'),'50');
  assert.throws(()=>m.poundsToPennies('1.234'),/two decimal places/);assert.throws(()=>m.poundsToPennies(''),/nonnegative/);
  assert.equal(m.rateToBps('34.5'),3450);assert.equal(m.rateToBps('0'),0);assert.equal(m.rateToBps('1000'),100000);
  assert.throws(()=>m.rateToBps(''),/blank is unknown, not 0%/);assert.throws(()=>m.rateToBps('1000.01'),/blank is unknown|supported range/);assert.throws(()=>m.rateToBps('1001'),/supported range/);
  assert.equal(m.minorToDecimal('12345'),'123.45');assert.equal(m.minorToDecimal(null),'0.00');
});
test('a simple term needs the check box, a source and an explicit APR',()=>{
  assert.throws(()=>m.buildTerm(account,simple({checked:false})),/Confirm the checked balance/);
  assert.throws(()=>m.buildTerm(account,simple({source:'  '})),/Enter the source/);
  assert.throws(()=>m.buildTerm(account,simple({apr:''})),/blank is unknown/);
  const t=m.buildTerm(account,simple({date:'2026-11-30',page:'2'}));
  assert.deepEqual(t,{accountId:account.id,version:3,rateType:'purchase',source:'Statement',simpleBalance:true,sourceDate:'2026-11-30',page:2,annualRateBps:3450});
  assert.equal(m.buildTerm(account,simple({apr:'0'})).annualRateBps,0);
});
test('a mixed term carries split balances, promotions and the allocation confirmation',()=>{
  const d=simple({advanced:true,apr:'',splits:[
    {kind:'purchase',amount:'50',rate:'34.5',priority:'1',promo:false,promoRate:'',ends:''},
    {kind:'balance_transfer',amount:'50',rate:'34.5',priority:'2',promo:true,promoRate:'0',ends:'2027-01-15'}]});
  const t=m.buildTerm(account,d);
  assert.equal(t.rateType,'mixed');assert.equal(t.simpleBalance,false);assert.equal(t.allocationConfirmed,true);assert.equal(t.annualRateBps,undefined);
  assert.deepEqual(t.components[1],{id:'split-2',kind:'balance_transfer',balanceMinor:'5000',annualRateBps:3450,priority:2,promoRateBps:0,promoEndsOn:'2027-01-15'});
  d.splits[1].ends='';assert.throws(()=>m.buildTerm(account,d),/promotion expiry/);
});
test('confirmation must match the exact term regardless of key order, and any edit breaks it',()=>{
  const term=m.buildTerm(account,simple());
  const reordered=Object.fromEntries(Object.entries(term).reverse());
  const saved={term:reordered,confirmation:'1.abc',confirmedAt:'now'};
  assert.equal(m.checkedTerm(account,simple(),saved).confirmation,'1.abc');
  assert.throws(()=>m.checkedTerm(account,simple({apr:'0'}),saved),/Confirm this APR and source before calculating/);
  assert.throws(()=>m.checkedTerm(account,simple(),undefined),/Confirm this APR/);
});
test('scenario bodies match the legacy API contract',()=>{
  const common={startMonth:'2026-12',budget:'100',account:'',savingsAccount:'',target:'100',contribution:'20'};
  const saved={term:m.buildTerm(account,simple()),confirmation:'1.abc',confirmedAt:'now'};
  const args={snapshotId:'snap',period:'2026-12',common,chosen:[account],savingsFallback:'sav',draftOf:()=>simple({payment:'75'}),confirmations:{[account.id]:saved}};
  const debt=m.scenarioBody({...args,mode:'debt'});
  assert.equal(debt.action,'debt');assert.equal(debt.paymentMinor,'7500');assert.equal(debt.terms.length,1);assert.equal(debt.terms[0].confirmation,'1.abc');
  const port=m.scenarioBody({...args,mode:'portfolio'});
  assert.equal(port.action,'portfolio');assert.equal(port.totalPaymentMinor,'10000');assert.equal(port.terms[0].paymentMinor,'7500');
  const unset=m.scenarioBody({...args,mode:'debt',draftOf:()=>simple()});
  assert.equal(unset.paymentMinor,'2500','falls back to the saved payment');
  assert.deepEqual(m.scenarioBody({...args,mode:'savings'}),{snapshotId:'snap',period:'2026-12',startMonth:'2026-12',action:'savings',accountId:'sav',targetMinor:'10000',contributionMinor:'2000'});
  assert.throws(()=>m.scenarioBody({...args,mode:'debt',chosen:[]}),/Select at least one debt/);
  assert.throws(()=>m.scenarioBody({...args,mode:'debt',confirmations:{}}),/Confirm this APR/);
});
test('only owed cards and catalogue accounts are candidates for server-checked scenarios',()=>{
  assert.equal(m.isDebtCandidate(account),true);assert.equal(m.isDebtCandidate({...account,kind:'loan'}),false);assert.equal(m.isDebtCandidate({...account,balanceMinor:'0'}),false);
});
test('statement APR suggestions are transient, validated and never confirmed',()=>{
  let n=0;const off=apr.subscribeAprSuggestion(()=>n++);
  apr.offerAprSuggestion({value:34.5,source:'S',date:'2026-11-30',page:2,extra:'x'});
  assert.deepEqual(apr.getAprSuggestion(),{value:'34.5',source:'S',date:'2026-11-30',page:2});
  apr.offerAprSuggestion({value:{}});assert.equal(apr.getAprSuggestion(),null);
  apr.offerAprSuggestion(null);assert.equal(n,3);off();
});
