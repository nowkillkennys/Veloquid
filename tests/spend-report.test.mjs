import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {tagMap}=loadTs('lib/home/spending.ts');
const {buildReport,SPAN,isGrouping}=loadTs('lib/spending/report.ts');
const tx=(o)=>({id:Math.random().toString(36),name:'X',date:'2026-12-05',account:null,tagId:'uncategorised',...o,amountMinor:String(o.amountMinor)});
const tags=tagMap([]);
const rows=[
  tx({name:'Tesco',amountMinor:-2000,tagId:'tag-2'}),
  tx({name:'Tesco',amountMinor:-1000,tagId:'tag-2',date:'2026-12-09'}),
  tx({name:'Tesco',amountMinor:500,tagId:'tag-2'}),               // refund
  tx({name:'Cafe',amountMinor:-700,tagId:'tag-5'}),
  tx({name:'Wages',amountMinor:250000,tagId:'tag-0'}),            // income
  tx({name:'Skip',amountMinor:-900,tagId:'tag-3',excludeFromReports:true}),
  tx({name:'Move',amountMinor:-900,tagId:'tag-3',transferId:'t'}),
  tx({name:'Pot',amountMinor:-400,excludeFromReports:true,bankMovement:{kind:'pot_transfer',potName:'Rent'}}),
  tx({name:'Pot2',amountMinor:-600,excludeFromReports:false,bankMovement:{kind:'pot_transfer',potName:'Bills'}}),
  tx({name:'Old',amountMinor:-300,tagId:'tag-1',date:'2026-11-30'}),
];
test('month report follows Home spend rules',()=>{
  const r=buildReport({transactions:rows,tags,month:'2026-12',span:1});
  assert.equal(r.outMinor,3800n); // 2000+1000+700-500
  assert.equal(r.inMinor,250000n);
  assert.equal(r.refundsMinor,500n);
  assert.equal(r.netMinor,250000n-3800n);
  assert.deepEqual(r.categories.map(c=>[c.name,c.minor]),[['Groceries',2500n],['Eating out',700n],['Pot transfer',600n]]);
  assert.equal(r.categories[0].permille,Number(2500n*1000n/3800n));
  assert.equal(r.rowCount,6);
});
test('merchants are gross outgoing by name; frequency orders by count',()=>{
  const r=buildReport({transactions:rows,tags,month:'2026-12',span:1});
  assert.deepEqual(r.merchants.map(m=>[m.name,m.minor,m.count]),[['Tesco',3000n,2],['Cafe',700n,1],['Pot2',600n,1]]);
  assert.equal(r.frequency[0].name,'Tesco');
});
test('multi-month window and grouping helpers',()=>{
  const r=buildReport({transactions:rows,tags,month:'2026-12',span:SPAN.Quarterly});
  assert.equal(r.startMonth,'2026-10');
  assert.ok(r.categories.some(c=>c.name==='Home'&&c.minor===300n));
  assert.equal(isGrouping('Yearly'),true); assert.equal(isGrouping('Weekly'),false);
});
test('empty period',()=>{
  const r=buildReport({transactions:rows,tags,month:'2025-01',span:1});
  assert.equal(r.rowCount,0); assert.equal(r.outMinor,0n);
});
