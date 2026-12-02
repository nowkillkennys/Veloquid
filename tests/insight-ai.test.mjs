import test from 'node:test';import assert from 'node:assert/strict';import {loadTs} from './helpers/load-ts.mjs';
const {buildOptions,explainOptions}=loadTs('lib/server/insights/gemini.ts',{'../db':{},'./usage':{}});
const snapshot={period:'2026-12',observedAt:'2026-12-02T12:00:00Z',snapshotId:'id',accounts:[{name:'Never send this',id:'private-id'}],facts:[{id:'spending',label:'Recorded outgoing',amountMinor:'10000',count:3}],missingInputs:[]};
const options=buildOptions(snapshot,null);
test('AI disabled, missing consent and unsupported outputs never masquerade as success',async()=>{
 let calls=0;const generate=async()=>{calls++;return {recommendations:[{optionId:'spending-review'}]};};
 await assert.rejects(explainOptions({enabled:false,consent:true,snapshot,options},generate));
 await assert.rejects(explainOptions({enabled:true,consent:false,snapshot,options},generate));assert.equal(calls,0);
 for(const output of [{recommendations:[{optionId:'other'}]},{recommendations:[{optionId:'spending-review',text:'made up'}]},{recommendations:[{optionId:'spending-review'},{optionId:'spending-review'}]}])await assert.rejects(explainOptions({enabled:true,consent:true,snapshot,options},async()=>output));
});
test('AI sees aggregates and allowlisted options, never account names or merchant instructions',async()=>{
 const result=await explainOptions({enabled:true,consent:true,snapshot,options},async(payload,signal)=>{
  assert.ok(signal instanceof AbortSignal);assert.equal(JSON.stringify(payload).includes('Never send'),false);assert.equal(JSON.stringify(payload).includes('private-id'),false);return {recommendations:[{optionId:'spending-review'}]};
 });assert.equal(result.recommendations[0].id,'spending-review');assert.match(result.recommendations[0].text,/£100/);
});
test('provider failures stay errors and local options are unchanged',async()=>{
 const before=JSON.stringify(options);await assert.rejects(explainOptions({enabled:true,consent:true,snapshot,options},async()=>{throw new Error('provider failure');}));assert.equal(JSON.stringify(options),before);
});
test('AI options include calculated promo-expiry risk and a concrete spending target',()=>{
 const r={status:'paid',months:12,interestMinor:'1000',promotions:[{endsOn:'2027-06-15',measuredMonth:'2027-06',remainingAtMonthEndMinor:'12345',revertsToBps:3450}]};
 const choices=buildOptions(snapshot,{kind:'debt',results:{baseline:r,extra25:r,extra50:r}});
 assert.ok(choices.some(o=>o.id.startsWith('promo-deadline')&&o.text.includes('£123.45')&&o.text.includes('34.50%')));
 assert.ok(choices.some(o=>o.id==='spending-target-10'&&o.text.includes('£10.00')));
});
test('expired promotions never suggest acting before a past deadline',()=>{
 const r={status:'paid',months:12,interestMinor:'1000',promotions:[{endsOn:'2026-11-30',measuredMonth:'2026-12',remainingAtMonthEndMinor:'12345',revertsToBps:3450}]};
 const choice=buildOptions(snapshot,{kind:'debt',results:{baseline:r,extra25:r,extra50:r}}).find(o=>o.id.startsWith('promo-deadline'));
 assert.match(choice.text,/already ended/);assert.equal(choice.text.includes('before the deadline'),false);
});
