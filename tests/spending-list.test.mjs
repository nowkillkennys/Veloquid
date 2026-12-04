import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {shiftMonth,monthLabel,monthRows,accountTransactions}=loadTs('lib/spending/list.ts');
const {tagMap}=loadTs('lib/home/spending.ts');

const tags=tagMap([{id:'t-shop',name:'Shopping'},{id:'t-gamble',name:'Gambling'}]);
const accounts=[{id:'acc-1',name:'Current'},{id:'acc-2',name:'Card'}];
const tx=(id,name,date,amountMinor,extra={})=>({id,name,date,amountMinor,account:'acc-1',tagId:'uncategorised',...extra});
const base=[
  tx('a','Tesco','2026-12-01','-1250',{tagId:'tag-2'}),
  tx('b','Salary','2026-12-01','250000',{tagId:'tag-0'}),
  tx('c','Coffee shop','2026-12-03','-350',{account:'acc-2',tagId:'t-shop'}),
  tx('d','Move to pot','2026-12-03','-10000',{bankMovement:{kind:'pot_transfer',potName:'Holiday'}}),
  tx('e','Lottery','2026-12-02','-2000',{tagId:'t-gamble',excludeFromReports:true}),
  tx('f','Savings sweep','2026-12-02','-5000',{transferId:'x1'}),
  tx('g','Refund','2026-11-30','999',{tagId:'tag-2'}),
];
const ids=(groups)=>groups.map((g)=>g.rows.map((r)=>r.id));

test('shiftMonth across years both ways',()=>{
  assert.equal(shiftMonth('2026-01',-1),'2025-12');
  assert.equal(shiftMonth('2025-12',1),'2026-01');
  assert.equal(shiftMonth('2026-12',-12),'2025-12');
  assert.equal(shiftMonth('2026-03',0),'2026-03');
  assert.equal(shiftMonth('2026-02',-14),'2024-12');
});

test('monthLabel',()=>{
  assert.equal(monthLabel('2026-12'),'December 2026');
  assert.equal(monthLabel('2025-01'),'January 2025');
});

test('month filter keeps only rows in the month',()=>{
  const groups=monthRows({transactions:base,tags,accounts,month:'2026-12'});
  const all=groups.flatMap((g)=>g.rows.map((r)=>r.id)).sort();
  assert.deepEqual(all,['a','b','c','d','e','f']);
  assert.deepEqual(monthRows({transactions:[],tags,accounts,month:'2026-12'}),[]);
});

test('search matches name and category case-insensitively',()=>{
  const byName=monthRows({transactions:base,tags,accounts,month:'2026-12',filter:{search:'  TESCO '}});
  assert.deepEqual(ids(byName),[['a']]);
  const byCategory=monthRows({transactions:base,tags,accounts,month:'2026-12',filter:{search:'shopping'}});
  assert.deepEqual(ids(byCategory),[['c']]);
  const none=monthRows({transactions:base,tags,accounts,month:'2026-12',filter:{search:'zzz'}});
  assert.deepEqual(none,[]);
});

test('category filter is exact',()=>{
  const groups=monthRows({transactions:base,tags,accounts,month:'2026-12',filter:{category:'Groceries'}});
  assert.deepEqual(ids(groups),[['a']]);
  const partial=monthRows({transactions:base,tags,accounts,month:'2026-12',filter:{category:'Grocer'}});
  assert.deepEqual(partial,[]);
});

test('account filter and accountName',()=>{
  const groups=monthRows({transactions:base,tags,accounts,month:'2026-12',filter:{accountId:'acc-2'}});
  assert.deepEqual(ids(groups),[['c']]);
  assert.equal(groups[0].rows[0].accountName,'Card');
  const current=monthRows({transactions:base,tags,accounts,month:'2026-12'});
  const tesco=current.flatMap((g)=>g.rows).find((r)=>r.id==='a');
  assert.equal(tesco.accountName,'Current');
  assert.equal('accountName' in tesco,true);
});

test('direction filter by sign',()=>{
  const out=monthRows({transactions:base,tags,accounts,month:'2026-12',filter:{direction:'out'}});
  assert.deepEqual(out.flatMap((g)=>g.rows.map((r)=>r.id)).sort(),['a','c','d','e','f']);
  const inn=monthRows({transactions:base,tags,accounts,month:'2026-12',filter:{direction:'in'}});
  assert.deepEqual(inn.flatMap((g)=>g.rows.map((r)=>r.id)),['b']);
  const everything=monthRows({transactions:base,tags,accounts,month:'2026-12',filter:{direction:'all'}});
  assert.equal(everything.flatMap((g)=>g.rows).length,6);
});

test('day groups sorted newest first, rows newest entry first, with net',()=>{
  const groups=monthRows({transactions:base,tags,accounts,month:'2026-12'});
  assert.deepEqual(groups.map((g)=>g.date),['2026-12-03','2026-12-02','2026-12-01']);
  // input order within 2026-12-03 is c then d; reversed gives d then c
  assert.deepEqual(groups[0].rows.map((r)=>r.id),['d','c']);
  assert.equal(groups[0].netMinor,-10350n);
  // 2026-12-02: e then f in input, reversed gives f then e
  assert.deepEqual(groups[1].rows.map((r)=>r.id),['f','e']);
  assert.equal(groups[1].netMinor,-7000n);
  // 2026-12-01: a then b in input, reversed gives b then a
  assert.deepEqual(groups[2].rows.map((r)=>r.id),['b','a']);
  assert.equal(groups[2].netMinor,248750n);
  assert.equal(typeof groups[0].netMinor,'bigint');
});

test('net reflects only shown (filtered) rows',()=>{
  const groups=monthRows({transactions:base,tags,accounts,month:'2026-12',filter:{direction:'out'}});
  const day1=groups.find((g)=>g.date==='2026-12-01');
  assert.deepEqual(day1.rows.map((r)=>r.id),['a']);
  assert.equal(day1.netMinor,-1250n);
});

test('day label formatting',()=>{
  const groups=monthRows({transactions:base,tags,accounts,month:'2026-12'});
  assert.equal(groups[0].label,'Thu 3 Dec');
  assert.equal(groups[2].label,'Tue 1 Dec');
});

test('tags: transfer, not in reports, pot',()=>{
  const groups=monthRows({transactions:base,tags,accounts,month:'2026-12'});
  const byId=Object.fromEntries(groups.flatMap((g)=>g.rows).map((r)=>[r.id,r]));
  assert.deepEqual(byId.f.tags,['Transfer']);
  assert.deepEqual(byId.e.tags,['Not in reports']);
  assert.deepEqual(byId.d.tags,['Pot']);
  assert.deepEqual(byId.a.tags,[]);
  assert.equal(byId.d.category,'Pot transfer');
  assert.equal(byId.e.category,'Gambling');
});

test('rows carry category, amount and date',()=>{
  const groups=monthRows({transactions:base,tags,accounts,month:'2026-12'});
  const row=groups.flatMap((g)=>g.rows).find((r)=>r.id==='c');
  assert.deepEqual(row,{id:'c',name:'Coffee shop',date:'2026-12-03',amountMinor:'-350',category:'Shopping',accountName:'Card',tags:[]});
});

test('does not mutate input',()=>{
  const copy=JSON.stringify(base);
  monthRows({transactions:base,tags,accounts,month:'2026-12'});
  assert.equal(JSON.stringify(base),copy);
});

test('accountTransactions newest first, filtered and limited',()=>{
  assert.deepEqual(accountTransactions(base,'acc-1').map((t)=>t.id),['d','f','e','b','a','g']);
  assert.deepEqual(accountTransactions(base,'acc-1',2).map((t)=>t.id),['d','f']);
  assert.deepEqual(accountTransactions(base,'acc-2').map((t)=>t.id),['c']);
  assert.deepEqual(accountTransactions(base,'none'),[]);
});
