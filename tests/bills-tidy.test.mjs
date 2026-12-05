import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const b=loadTs('lib/bills/tidy.ts');
const ev=(id,date,amountMinor,extra={})=>({id,name:id,date,amountMinor:String(amountMinor),account:'acc',paid:false,...extra});

test('total line and payday line',()=>{
  assert.equal(b.billsTotalText(5538n,3,'2026-12-26'),'£55.38 of bills before payday on 26 December');
  assert.equal(b.billsTotalText(5538n,3,null),'£55.38 of bills in the next 30 days');
  assert.equal(b.billsTotalText(0n,0,'2026-12-26'),'No bills due before payday on 26 December');
  assert.equal(b.paydayText({date:'2026-12-26',name:'ACME PAYROLL',source:'detected'}),'Payday 26 December, from ACME PAYROLL');
  assert.equal(b.paydayText({date:'2026-12-26',name:'Salary',source:'planner'}),'Payday 26 December, from Salary');
  assert.equal(b.paydayText({date:'2026-12-31',name:'Your payday',source:'manual'}),'Payday 31 December, set by you');
});

test('row detail: cadence, paid, overdue, removed account',()=>{
  assert.deepEqual(b.billDetail(ev('Netflix','2026-12-15',-1099,{frequency:'Monthly',interval:1}),'2026-12-05','Barclays'),{text:'Tue 15 Dec, every month, Barclays',tone:'muted'});
  assert.deepEqual(b.billDetail(ev('MOT','2027-01-12',-5485,{frequency:'One-off'}),'2026-12-05','Barclays'),{text:'Once, 12 January, Barclays',tone:'muted'});
  assert.deepEqual(b.billDetail(ev('Insurance','2027-03-03',-24000,{frequency:'Yearly'}),'2026-12-05','Monzo'),{text:'Wed 3 Mar, every year, Monzo',tone:'muted'});
  assert.deepEqual(b.billDetail(ev('Gym','2026-12-01',-3000,{frequency:'Monthly',paid:true}),'2026-12-05','Monzo'),{text:'Paid, Tue 1 Dec, every month, Monzo',tone:'muted'});
  assert.deepEqual(b.billDetail(ev('Rent','2026-12-01',-30000,{frequency:'Monthly'}),'2026-12-05','Monzo'),{text:'Overdue since 1 December, every month, Monzo',tone:'danger'});
  assert.equal(b.billDetail(ev('Old','2026-12-20',-100,{account:null}),'2026-12-05',undefined).text,'Once, 20 December, account removed, edit to choose another');
});

test('groups: before payday first (with overdue), then months; totals are unpaid money out',()=>{
  const rows=[ev('Water','2026-12-22',-3840),ev('Rent','2026-12-01',-30000),ev('Pay','2026-12-26',245000),ev('Gym','2026-12-10',-3000,{paid:true}),
    ev('Council','2026-12-28',-15000),ev('Car','2027-01-12',-5485),ev('Netflix','2026-12-15',-1099)];
  const g=b.billGroups(rows,'2026-12-05','2026-12-26');
  assert.deepEqual(g.map(x=>[x.heading,x.rows.map(r=>r.id),x.outMinor]),[
    ['Before payday',['Rent','Gym','Netflix','Water'],34939n],
    ['December',['Pay','Council'],15000n],
    ['January 2027',['Car'],5485n],
  ]);
  const none=b.billGroups(rows,'2026-12-05',null);
  assert.deepEqual(none.map(x=>x.heading),['December','January 2027']);
  assert.deepEqual(b.billGroups([],'2026-12-05',null),[]);
});

test('suggestion cadence: fortnightly reads every 2 weeks',()=>{
  assert.equal(b.suggestionCadence({frequency:'Monthly',next:'2026-12-15'}),'Every month, 15th');
  assert.equal(b.suggestionCadence({frequency:'Fortnightly',next:'2026-12-04'}),'Every 2 weeks, Friday');
  assert.equal(b.suggestionCadence({frequency:'Weekly',next:'2026-12-07'}),'Every week, Monday');
});
