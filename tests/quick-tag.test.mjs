import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {merchantOf,normaliseMerchant,looksLikeReference,eligible,quickTagGroups,choosableTags}=loadTs('lib/spending/quick-tag.ts');
const {tagMap}=loadTs('lib/home/spending.ts');
const tx=(o)=>({id:o.id||Math.random().toString(36),name:'X',date:'2026-12-05',account:null,tagId:'uncategorised',...o,amountMinor:String(o.amountMinor)});
test('merchant normalisation matches legacy',()=>{
  assert.equal(merchantOf('TESCO STORES 3245 LEEDS GBR'),'TESCO STORES 3245 LEEDS');
  assert.equal(merchantOf('Tesco Stores 3245 GB'),'Tesco Stores');
  assert.equal(merchantOf('12345'),'12345');
  assert.equal(normaliseMerchant('Tesco  Stores!'),'tesco stores');
  assert.equal(looksLikeReference('AB12345678'),true); assert.equal(looksLikeReference('Tesco'),false);
});
test('eligibility excludes manual, transfers, pots and excluded rows',()=>{
  assert.equal(eligible(tx({amountMinor:-1})),true);
  for(const o of [{manualTag:true},{transferId:'t'},{bankMovement:{kind:'pot_transfer',potName:'x'}},{excludeFromReports:true},{tagId:'tag-2'}])
    assert.equal(eligible(tx({amountMinor:-1,...o})),false);
});
test('groups by merchant, biggest first, absolute totals',()=>{
  const g=quickTagGroups([tx({name:'Costa 1',amountMinor:-300}),tx({name:'COSTA',amountMinor:-200}),tx({name:'Big',amountMinor:-9000}),tx({name:'Costa GB',amountMinor:-100}),tx({name:'Done',amountMinor:-5,tagId:'tag-2'})]);
  assert.deepEqual(g.map(x=>[x.key,x.rows.length,x.totalMinor]),[['costa',3,600n],['big',1,9000n]]);
});
test('choosable tags never include Uncategorised',()=>{
  assert.ok(!choosableTags(tagMap([{id:'c',name:'Gambling'}])).some(t=>t.id==='uncategorised'));
});
test('fresh-ledger recheck uses eligibility (manual tag or exclusion drops a row)',()=>{
  const fresh=[tx({id:'a',amountMinor:-1}),tx({id:'b',amountMinor:-1,manualTag:true}),tx({id:'c',amountMinor:-1,excludeFromReports:true})];
  assert.deepEqual(fresh.filter(t=>['a','b','c'].includes(t.id)&&eligible(t)).map(t=>t.id),['a']);
});
