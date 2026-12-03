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
test('upcoming bills are unpaid outgoings including overdue, soonest first',()=>{
  const events=[ev('B','2026-12-10',-100),ev('A','2026-12-04',-200),ev('Past','2026-12-01',-1),ev('Paid','2026-12-05',-1,{paid:true}),ev('In','2026-12-06',500)];
  assert.deepEqual(upcomingBills(events,'2026-12-03',2).map(e=>e.id),['Past','A']);
  assert.deepEqual(upcomingBills(events,'2026-12-03',5).map(e=>e.id),['Past','A','B']);
});
test('balance after bills: included current accounts minus unpaid bills (incl. overdue) before payday on those accounts',()=>{
  const accounts=[
    {id:'cur',name:'Monzo',provider:'Monzo',kind:'current',signedMinor:'128640'},
    {id:'pot',name:'Rent',provider:'Monzo',kind:'savings',signedMinor:'64000',parentAccountId:'cur'},
    {id:'off',name:'Old',provider:'X',kind:'current',signedMinor:'99999',included:false},
    {id:'card',name:'Capital One',provider:'Capital One',kind:'credit_card',signedMinor:'-25000'},
  ];
  const events=[ev('Rent','2026-12-05',-2000),ev('Energy','2026-12-08',-6400,{account:'cur'}),ev('After','2026-12-09',-100),ev('Card','2026-12-06',-500,{account:'card'}),ev('Paid','2026-12-04',-999,{paid:true}),ev('Late','2026-12-01',-300,{account:'cur'}),ev('LateCard','2026-11-30',-700,{account:'card'}),ev('LatePaid','2026-11-29',-800,{paid:true})];
  assert.deepEqual(balanceAfterBills({accounts,events,today:'2026-12-03',until:'2026-12-09'}),{availableMinor:128640n,billsMinor:-8700n,afterMinor:119940n,billsCount:3,overdueCount:1});
});
test('payday today counts; after tomorrow skips it; stale detections beyond the roll cap are dropped',()=>{
  const recurring=[{name:'Pay',amountMinor:'1',frequency:'Weekly',gapDays:7,next:'2026-12-03',account:null,count:3,direction:'in'}];
  assert.deepEqual(nextPayday({today:'2026-12-03',events:[],recurring}),{date:'2026-12-03',name:'Pay',source:'detected'});
  assert.deepEqual(nextPayday({today:'2026-12-03',events:[],recurring,after:'tomorrow'}),{date:'2026-12-10',name:'Pay',source:'detected'});
  const events=[ev('Sal','2026-12-03',100000),ev('Sal2','2026-12-20',100000)];
  assert.equal(nextPayday({today:'2026-12-03',events,recurring:[],after:'tomorrow'}).date,'2026-12-20');
  const stale=[{name:'Old',amountMinor:'1',frequency:'Daily',gapDays:1,next:'2000-01-01',account:null,count:3,direction:'in'}];
  assert.equal(nextPayday({today:'2026-12-03',events:[],recurring:stale}),null);
});
