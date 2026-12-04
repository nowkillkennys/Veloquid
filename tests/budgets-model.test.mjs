import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {tagMap}=loadTs('lib/home/spending.ts');
const m=loadTs('lib/budgets/model.ts');
const tags=tagMap([{id:'c1',name:'Gambling',color:'#123456'}]);
const tx=(o)=>({id:Math.random().toString(36),name:'X',date:'2026-12-05',account:null,tagId:'uncategorised',...o,amountMinor:String(o.amountMinor)});
const budget={id:'b1',name:'Food',limitMinor:'10000',tagIds:['tag-2'],color:'#ffc800'};
const win={start:'2026-12-01',end:'2027-01-01'};
test('progress follows Home spend rules',()=>{
  const p=m.budgetProgress(budget,[
    tx({amountMinor:-4250,tagId:'tag-2'}),
    tx({amountMinor:500,tagId:'tag-2'}),                       // refund reduces spend
    tx({amountMinor:-900,tagId:'tag-2',transferId:'t'}),       // transfer ignored
    tx({amountMinor:-900,tagId:'tag-2',excludeFromReports:true}),
    tx({amountMinor:-900,tagId:'tag-1'}),                      // other tag
    tx({amountMinor:-900,tagId:'tag-2',date:'2027-01-01'}),    // outside window
    tx({amountMinor:-900,tagId:'tag-2',bankMovement:{kind:'pot_transfer',potName:'P'}}), // counted: tagged
  ],tags,win);
  assert.equal(p.spentMinor,4650n);assert.equal(p.remainingMinor,5350n);assert.equal(p.percent,46);assert.equal(p.over,false);
});
test('uncategorised pot movements and income are not budget spend or refunds',()=>{
  const b={...budget,tagIds:['uncategorised']};
  const p=m.budgetProgress(b,[tx({amountMinor:-500,bankMovement:{kind:'pot_transfer',potName:'P'}}),tx({amountMinor:700,tagId:'uncategorised'})],tags,win);
  assert.equal(p.spentMinor,0n);
});
test('over budget caps the bar but not the percentage',()=>{
  const p=m.budgetProgress(budget,[tx({amountMinor:-25000,tagId:'tag-2'})],tags,win);
  assert.equal(p.over,true);assert.equal(p.percent,250);assert.equal(p.barPercent,100);assert.equal(p.remainingMinor,-15000n);
});
test('42.50 of 100 is 42 percent',()=>{
  assert.equal(m.budgetProgress(budget,[tx({amountMinor:-4250,tagId:'tag-2'})],tags,win).percent,42);
});
test('missing tags match nothing; totals add up',()=>{
  const gone={...budget,tagIds:['zzz']};
  const ps=[m.budgetProgress(gone,[tx({amountMinor:-100,tagId:'tag-2'})],tags,win),m.budgetProgress(budget,[tx({amountMinor:-2500,tagId:'tag-2'})],tags,win)];
  const t=m.budgetTotals([gone,budget],ps);assert.equal(t.spentMinor,2500n);assert.equal(t.limitMinor,20000n);assert.equal(t.percent,12);
});
test('budget windows',()=>{
  assert.deepEqual(m.budgetWindow('Monthly','2026-01-31','2026-02-15'),{start:'2026-01-31',end:'2026-02-28'});
  assert.deepEqual(m.budgetWindow('Monthly','2026-12-01','2026-12-20'),{start:'2026-12-01',end:'2027-01-01'});
  assert.deepEqual(m.budgetWindow('Weekly','2026-12-01','2026-12-10'),{start:'2026-12-08',end:'2026-12-15'});
  assert.deepEqual(m.budgetWindow('Four-weekly','2026-12-01','2026-12-30'),{start:'2026-12-29',end:'2027-01-26'});
  assert.deepEqual(m.budgetWindow('Weekly','2026-12-10','2026-12-01'),{start:'2026-12-10',end:'2026-12-17'});
});
test('limit parsing mirrors the server range',()=>{
  assert.equal(m.parseLimit('0.01'),1n);assert.equal(m.parseLimit('1000000'),100000000n);assert.equal(m.parseLimit('12.5'),1250n);
  for(const bad of ['0','0.00','1000000.01','1.234','-5','','abc','1e3'])assert.equal(m.parseLimit(bad),null,bad);
});
const set={version:7,duration:'Weekly',start:'2026-12-01',budgets:[budget,{id:'b2',name:'Fun',limitMinor:'5005',tagIds:['c1'],color:'#112233'}]};
const avail=new Set(['tag-1','tag-2','c1']);
test('validation',()=>{
  const ok={id:'n',name:'Home',limit:'20',tagIds:['tag-1']};
  assert.equal(m.validateBudget(set,ok,avail),null);
  assert.match(m.validateBudget(set,{...ok,name:'  '},avail),/1–40/);
  assert.match(m.validateBudget(set,{...ok,name:'x'.repeat(41)},avail),/1–40/);
  assert.match(m.validateBudget(set,{...ok,name:'food'},avail),/unique/);
  assert.equal(m.validateBudget(set,{...ok,id:'b1',name:'FOOD'},avail),null);
  assert.equal(m.validateBudget(set,{...ok,limit:'0'},avail),m.LIMIT_ERROR);
  assert.match(m.validateBudget(set,{...ok,tagIds:[]},avail),/at least one/);
  assert.match(m.validateBudget(set,{...ok,tagIds:['nope']},avail),/at least one/);
  const full={...set,budgets:Array.from({length:20},(_,i)=>({...budget,id:'i'+i,name:'B'+i}))};
  assert.match(m.validateBudget(full,ok,avail),/up to 20/);
});
test('command builders keep other budgets, version, period and colour',()=>{
  const input={id:'n',name:' Home ',limit:'20',tagIds:['tag-1']};
  const c=m.buildBudgetCreate(set,input);
  assert.equal(c.version,7);assert.equal(c.duration,'Weekly');assert.equal(c.start,'2026-12-01');
  assert.deepEqual(c.budgets.map(b=>b.id),['b1','b2','n']);assert.equal(c.budgets[1].limit,'50.05');assert.deepEqual(c.budgets[2],{id:'n',name:'Home',limit:'20',color:'#ffc800',tagIds:['tag-1']});
  const u=m.buildBudgetUpdate(set,{id:'b2',name:'Fun2',limit:'9.99',tagIds:['c1']});
  assert.deepEqual(u.budgets[1],{id:'b2',name:'Fun2',limit:'9.99',color:'#112233',tagIds:['c1']});assert.deepEqual(u.budgets[0],{id:'b1',name:'Food',limit:'100.00',color:'#ffc800',tagIds:['tag-2']});
  assert.deepEqual(m.buildBudgetRemove(set,'b1').budgets.map(b=>b.id),['b2']);
  const p=m.buildBudgetPeriod(set,'Monthly','2026-12-15');assert.equal(p.duration,'Monthly');assert.equal(p.start,'2026-12-15');assert.equal(p.budgets.length,2);
});
test('budgetTransactions lists counted rows newest first with the largest outgoing amount',()=>{
  const rows=[tx({amountMinor:-4250,tagId:'tag-2',date:'2026-12-02'}),tx({amountMinor:-9000,tagId:'tag-2',date:'2026-12-09'}),tx({amountMinor:-100,tagId:'tag-3'}),tx({amountMinor:-500,tagId:'tag-2',transferId:'x'}),tx({amountMinor:-700,tagId:'tag-2',excludeFromReports:true}),tx({amountMinor:-800,tagId:'tag-2',date:'2027-01-01'}),tx({amountMinor:1000,tagId:'tag-2',date:'2026-12-03'})];
  const r=m.budgetTransactions(budget,rows,tags,win);
  assert.deepEqual(r.rows.map(x=>x.date),['2026-12-09','2026-12-03','2026-12-02']);
  assert.equal(r.largestMinor,9000n);
  assert.equal(m.budgetTransactions({...budget,tagIds:[]},rows,tags,win).largestMinor,0n);
});
test('presets match the legacy examples and resolve tags by name',()=>{
  assert.deepEqual(m.BUDGET_PRESETS.map(p=>[p.name,p.limit]),[['Food & groceries',300],['Home & bills',1400],['Getting around',120],['Leisure & shopping',250]]);
  const avail=[...tags.values()];
  const d=m.presetDraft(m.BUDGET_PRESETS[1],avail,[]);
  assert.equal(d.limit,'1400.00');assert.equal(d.tagIds.length,2);
  assert.equal(m.presetDraft(m.BUDGET_PRESETS[0],avail,['food & groceries']).name,'Food & groceries 2');
  assert.deepEqual(m.presetDraft({name:'X',tags:['Nope'],limit:5},avail,[]).tagIds,[]);
});
// Ported from the removed legacy analytics test (budget cycle boundaries).
test('month-end anchors clamp in short months and leap years',()=>{
  assert.deepEqual(m.budgetWindow('Monthly','2024-01-31','2024-02-28'),{start:'2024-01-31',end:'2024-02-29'});
  assert.deepEqual(m.budgetWindow('Monthly','2024-01-31','2024-03-30'),{start:'2024-02-29',end:'2024-03-31'});
  assert.deepEqual(m.budgetWindow('Monthly','2026-01-31','2026-03-30'),{start:'2026-02-28',end:'2026-03-31'});
});
test('weekly and four-weekly windows include their start and exclude the next period boundary',()=>{
  for(const [duration,anchor,start,end] of [['Weekly','2026-03-01','2026-03-15','2026-03-22'],['Four-weekly','2026-02-01','2026-03-01','2026-03-29']]){
    const w=m.budgetWindow(duration,anchor,start);assert.deepEqual(w,{start,end});
    const p=m.budgetProgress({...budget,tagIds:['tag-2']},[tx({amountMinor:-1000,tagId:'tag-2',date:start}),tx({amountMinor:-1000,tagId:'tag-2',date:end})],tags,w);
    assert.equal(p.spentMinor,1000n,duration);
  }
});
