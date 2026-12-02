import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';import {loadTs} from './helpers/load-ts.mjs';
process.env.VELOQUID_COMMAND_KEY=randomBytes(32).toString('hex');
const {buildSnapshot}=loadTs('lib/server/insights/snapshot.ts',{'@/lib/server/db':{},'../db':{},'../accounts':{},'../ledger-storage':{},'../encryption':{fingerprint:()=> 'snapshot'}});
const {confirmTerm,calculateScenarios}=loadTs('lib/server/insights/scenarios.ts');
const account={id:'11111111-1111-4111-8111-111111111111',name:'Synthetic Card',kind:'credit_card',version:1,balanceMinor:'100000',signedMinor:'-100000',paymentMinor:'5000',limitMinor:null,due:null};
const snapshot={snapshotId:'snapshot',observedAt:new Date().toISOString(),period:'2026-12',accounts:[account],facts:[],missingInputs:[],ai:{enabled:false,provider:'Google Gemini',model:'gemini-3.5-flash-lite'}};
const term={accountId:account.id,version:1,annualRateBps:3450,rateType:'purchase',source:'User checked statement',simpleBalance:true};
test('34.5% confirmation binds session, account, source and exact term',()=>{
 const approved=confirmTerm('owner','session',snapshot,term);
 const request={action:'debt',snapshotId:'snapshot',period:'2026-12',startMonth:'2026-12',terms:[{...term,confirmation:approved.confirmation}],paymentMinor:'5000'};
 assert.equal(calculateScenarios('owner','session',snapshot,request).kind,'debt');
 for(const altered of [{...term,annualRateBps:3500},{...term,version:2},{...term,source:'Changed'}])assert.throws(()=>calculateScenarios('owner','session',snapshot,{...request,terms:[{...altered,confirmation:approved.confirmation}]}));
 assert.throws(()=>calculateScenarios('owner','other-session',snapshot,request));
 assert.throws(()=>calculateScenarios('other-owner','session',snapshot,request));
 assert.throws(()=>calculateScenarios('owner','session',snapshot,{...request,snapshotId:'stale'}));
 assert.throws(()=>confirmTerm('owner','session',snapshot,{...term,annualRateBps:undefined}));
 assert.doesNotThrow(()=>confirmTerm('owner','session',snapshot,{...term,annualRateBps:0}));
 assert.throws(()=>confirmTerm('owner','session',snapshot,{...term,sourceDate:'2026-02-30'}));
});
test('debt credit balances and unsupported rates cannot become payoff estimates',()=>{
 assert.throws(()=>confirmTerm('owner','session',{...snapshot,accounts:[{...account,balanceMinor:'-100'}]},term));
 assert.throws(()=>confirmTerm('owner','session',snapshot,{...term,rateType:'cash'}));
 assert.throws(()=>confirmTerm('owner','session',snapshot,{...term,simpleBalance:false}));
});
test('snapshot excludes transfers, report exclusions and future rows without names in facts',()=>{
 const tx=(id,amountMinor,extra={})=>({id,date:'2026-12-01',amountMinor,name:'Do not transmit this merchant',...extra});
 const data=buildSnapshot([account],{version:1,transactions:[tx('a','-1000'),tx('b','200'),tx('c','-9900',{transferId:'x'}),tx('d','-9900',{excludeFromReports:true}),tx('e','-9900',{date:'2026-12-31'})]},'2026-12','owner',new Date('2026-12-02T12:00:00Z'));
 assert.equal(data.facts.find(f=>f.id==='spending').amountMinor,'1000');assert.equal(data.facts.find(f=>f.id==='money-in').amountMinor,'200');assert.equal(JSON.stringify(data.facts).includes('merchant'),false);
});
test('confirmed mixed split reconciles and profile edits invalidate confirmation',()=>{
 const mixed={accountId:account.id,version:1,rateType:'mixed',source:'User checked split statement',simpleBalance:false,allocationConfirmed:true,components:[{id:'purchases',kind:'purchase',balanceMinor:'50000',annualRateBps:3450,priority:1},{id:'transfer',kind:'balance_transfer',balanceMinor:'50000',annualRateBps:3450,priority:2,promoRateBps:0,promoEndsOn:'2027-06-15'}]};
 const approval=confirmTerm('owner','session',snapshot,mixed);
 const request={action:'debt',snapshotId:'snapshot',period:'2026-12',startMonth:'2026-12',terms:[{...mixed,confirmation:approval.confirmation}],paymentMinor:'10000'};
 assert.equal(calculateScenarios('owner','session',snapshot,request).kind,'debt');
 assert.throws(()=>confirmTerm('owner','session',snapshot,{...mixed,allocationConfirmed:false}));
 assert.throws(()=>confirmTerm('owner','session',snapshot,{...mixed,components:[mixed.components[0]]}));
 assert.throws(()=>calculateScenarios('owner','session',snapshot,{...request,terms:[{...request.terms[0],components:mixed.components.map(c=>({...c,promoEndsOn:c.promoEndsOn?'2027-07-15':undefined}))}]}));
});
