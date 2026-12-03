import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {addDays,daysBetween,nextPayday,upcomingBills,balanceAfterBills}=loadTs('lib/home/bills.ts');
const ev=(id,date,amountMinor,extra={})=>({id,name:id,date,amountMinor:String(amountMinor),account:null,paid:false,...extra});
test('date helpers',()=>{ assert.equal(addDays('2026-12-30',3),'2027-01-02'); assert.equal(daysBetween('2026-12-03','2026-12-09'),6); });
test('payday prefers the earliest upcoming income from planner or detector, rolling overdue detections forward',()=>{
  const events=[ev('Salary','2026-12-20',100000),ev('Old','2026-12-01',5000),ev('Paid income','2026-12-05',5000,{paid:true})];
  const recurring=[{name:'DWP ESA',amountMinor:'25040',frequency:'Fortnightly',gapDays:14,next:'2026-11-25',account:null,count:3,direction:'in'}];
  assert.deepEqual(nextPayday({today:'2026-12-03',events,recurring}),{date:'2026-12-09',name:'DWP ESA',source:'detected'});
  assert.deepEqual(nextPayday({today:'2026-12-03',events,recurring:[]}),{date:'2026-12-20',name:'Salary',source:'planner'});
  assert.equal(nextPayday({today:'2026-12-03',events:[],recurring:[]}),null);
});
test('upcoming bills are unpaid outgoings from today, soonest first',()=>{
  const events=[ev('B','2026-12-10',-100),ev('A','2026-12-04',-200),ev('Past','2026-12-01',-1),ev('Paid','2026-12-05',-1,{paid:true}),ev('In','2026-12-06',500)];
  assert.deepEqual(upcomingBills(events,'2026-12-03',2).map(e=>e.id),['A','B']);
});
test('balance after bills: included current accounts minus bills before payday on those accounts',()=>{
  const accounts=[
    {id:'cur',name:'Monzo',provider:'Monzo',kind:'current',signedMinor:'128640'},
    {id:'pot',name:'Rent',provider:'Monzo',kind:'savings',signedMinor:'64000',parentAccountId:'cur'},
    {id:'off',name:'Old',provider:'X',kind:'current',signedMinor:'99999',included:false},
    {id:'card',name:'Capital One',provider:'Capital One',kind:'credit_card',signedMinor:'-25000'},
  ];
  const events=[ev('Rent','2026-12-05',-2000),ev('Energy','2026-12-08',-6400,{account:'cur'}),ev('After','2026-12-09',-100),ev('Card','2026-12-06',-500,{account:'card'}),ev('Paid','2026-12-04',-999,{paid:true})];
  assert.deepEqual(balanceAfterBills({accounts,events,today:'2026-12-03',until:'2026-12-09'}),{availableMinor:128640n,billsMinor:-8400n,afterMinor:120240n,billsCount:2});
});
