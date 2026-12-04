import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const p=loadTs('lib/bills/payday.ts');
const man=(next,frequency)=>({mode:'manual',next,frequency});
test('weekly and four-weekly keep a future date and roll a past one forward',()=>{
  assert.equal(p.manualPayday(man('2026-12-10','weekly'),'2026-12-04'),'2026-12-10');
  assert.equal(p.manualPayday(man('2026-11-20','weekly'),'2026-12-04'),'2026-12-04');
  assert.equal(p.manualPayday(man('2026-11-20','weekly'),'2026-12-04','tomorrow'),'2026-12-11');
  assert.equal(p.manualPayday(man('2026-11-01','fourweekly'),'2026-12-04'),'2026-12-27');
});
test('monthly keeps the day and clamps short months',()=>{
  assert.equal(p.manualPayday(man('2026-10-31','monthly'),'2026-11-01'),'2026-11-30');
  assert.equal(p.manualPayday(man('2026-10-31','monthly'),'2026-12-01'),'2026-12-31');
  assert.equal(p.manualPayday(man('2026-10-31','monthly'),'2027-02-01'),'2027-02-28');
  assert.equal(p.manualPayday(man('2026-12-25','monthly'),'2026-12-04'),'2026-12-25');
});
test('last working day skips weekends and moves to the next month once passed',()=>{
  assert.equal(p.lastWorkingDay(2026,5),'2026-05-29'); // 31 May is a Sunday
  assert.equal(p.lastWorkingDay(2026,12),'2026-12-31');
  assert.equal(p.manualPayday(man('2026-01-30','lastworkingday'),'2026-12-04'),'2026-12-31');
  assert.equal(p.manualPayday(man('2026-01-30','lastworkingday'),'2026-12-31','tomorrow'),'2027-01-29');
});
test('auto or malformed settings give nothing; effectivePayday prefers manual',()=>{
  assert.equal(p.manualPayday(p.AUTO_PAYDAY,'2026-12-04'),null);
  const det={date:'2026-12-09',name:'DWP',source:'detected'};
  assert.deepEqual(p.effectivePayday(det,man('2026-12-20','monthly'),'2026-12-04'),{date:'2026-12-20',name:'Your payday',source:'manual'});
  assert.equal(p.effectivePayday(det,null,'2026-12-04'),det);
  assert.equal(p.effectivePayday(det,p.AUTO_PAYDAY,'2026-12-04'),det);
});
