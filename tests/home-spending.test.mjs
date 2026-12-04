import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {BUILTIN_TAGS,tagMap,categoryOf,spendingForMonth,uncategorisedCount}=loadTs('lib/home/spending.ts');
const tx=(o)=>({id:o.id||Math.random().toString(36),name:o.name||'X',date:o.date||'2026-12-05',amountMinor:String(o.amountMinor),account:null,tagId:o.tagId||'uncategorised',...o});
const tags=tagMap([{id:'c1',name:'Gambling',color:'#123456'}]);
const all=[...BUILTIN_TAGS.map(t=>t.id),'c1'];
test('builtin tag ids and names',()=>{
  assert.deepEqual(BUILTIN_TAGS.map(t=>t.name),['Income','Home','Groceries','Transport','Bills','Eating out','Shopping','Uncategorised']);
  assert.equal(tags.get('c1').name,'Gambling');
});
test('categoryOf maps pot movements, tags and unknown ids',()=>{
  assert.equal(categoryOf(tx({amountMinor:-500,bankMovement:{kind:'pot_transfer',potName:'Rent'}}),tags),'Pot transfer');
  assert.equal(categoryOf(tx({amountMinor:-500,tagId:'tag-2',bankMovement:{kind:'pot_transfer',potName:'Rent'}}),tags),'Groceries');
  assert.equal(categoryOf(tx({amountMinor:-500,tagId:'nope'}),tags),'Uncategorised');
});
test('spending follows the legacy dashboard rules',()=>{
  const rows=[
    tx({amountMinor:-2000,tagId:'tag-2'}),                       // groceries 20.00
    tx({amountMinor:500,tagId:'tag-2'}),                         // refund −5.00
    tx({amountMinor:-1000,tagId:'c1'}),                          // gambling 10.00
    tx({amountMinor:-700,tagId:'tag-5',excludeFromReports:true}),// excluded
    tx({amountMinor:-900,tagId:'tag-3',transferId:'t1'}),        // transfer
    tx({amountMinor:-300,tagId:'tag-1',date:'2026-11-30'}),      // other month
    tx({amountMinor:250000,tagId:'tag-0'}),                      // income, not refund
    tx({amountMinor:-400,bankMovement:{kind:'pot_transfer',potName:'Rent'}}), // pot transfer (counted only if selected)
  ];
  const r=spendingForMonth({transactions:rows,tags,dashboardTagIds:all,month:'2026-12'});
  assert.equal(r.totalMinor,2500n); // 2000-500+1000 ; pot transfer not a selected name
  assert.deepEqual(r.categories.map(c=>[c.name,c.minor]),[['Groceries',1500n],['Gambling',1000n]]);
  assert.equal(r.categories[1].color,'#123456');
  const only=spendingForMonth({transactions:rows,tags,dashboardTagIds:['tag-2'],month:'2026-12'});
  assert.equal(only.totalMinor,1500n);
});
test('uncategorised count uses the Sort-uncategorised eligibility',()=>{
  const rows=[tx({amountMinor:-1}),tx({amountMinor:-1,manualTag:true}),tx({amountMinor:-1,transferId:'x'}),tx({amountMinor:-1,bankMovement:{kind:'pot_transfer',potName:'P'}}),tx({amountMinor:-1,excludeFromReports:true}),tx({amountMinor:-1,tagId:'tag-1'})];
  assert.equal(uncategorisedCount(rows),1);
});
test('total is the sum of positive categories, so a refund-only category does not reduce it',()=>{
  const rows=[tx({amountMinor:-1000,tagId:'tag-2'}),tx({amountMinor:300,tagId:'tag-5'})];
  const r=spendingForMonth({transactions:rows,tags,dashboardTagIds:all,month:'2026-12'});
  assert.equal(r.totalMinor,1000n);
  assert.deepEqual(r.categories.map(c=>c.name),['Groceries']);
});
