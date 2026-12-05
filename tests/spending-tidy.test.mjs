import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const s=loadTs('lib/spending/tidy.ts');
const {wholePounds}=loadTs('lib/home/tidy.ts');

test('whole pounds round to the nearest pound and keep the minus sign',()=>{
  assert.equal(wholePounds(172900n),'£1,729');
  assert.equal(wholePounds(172950n),'£1,730');
  assert.equal(wholePounds(-499n),'−£5');
  assert.equal(wholePounds(0n),'£0');
});

test('month summary compares with the month before in whole pounds',()=>{
  assert.equal(s.monthSummary('2026-12',40674n,213574n),'Spent £406.74 in December, £1,729 less than November.');
  assert.equal(s.monthSummary('2026-01',50000n,40000n),'Spent £500.00 in January, £100 more than December.');
  assert.equal(s.monthSummary('2026-12',1000n,1000n),'Spent £10.00 in December, the same as November.');
  assert.equal(s.monthSummary('2026-12',1040n,1000n),'Spent £10.40 in December, £0.40 more than November.');
});

test('budget bar tone: under 80% fine, 80–100% close, over the target over',()=>{
  assert.equal(s.budgetTone(0n,10000n),'ok');
  assert.equal(s.budgetTone(7999n,10000n),'ok');
  assert.equal(s.budgetTone(8000n,10000n),'near');
  assert.equal(s.budgetTone(10000n,10000n),'near');
  assert.equal(s.budgetTone(10001n,10000n),'over');
  assert.equal(s.budgetTone(-500n,10000n),'ok'); // refunds can push spend below zero
});

test('remaining text says remaining or over',()=>{
  assert.equal(s.remainingText(18320n),'£183.20 remaining');
  assert.equal(s.remainingText(0n),'£0.00 remaining');
  assert.equal(s.remainingText(-1240n),'£12.40 over');
});

test('six-month average sentence',()=>{
  assert.equal(s.sixMonthAverageText(207160n),'£2,071.60 a month on average over six months');
});

test('budget period text uses the last included day',()=>{
  assert.equal(s.periodText('2026-12-01','2027-01-01'),'1–31 December');
  assert.equal(s.periodText('2026-11-29','2026-12-29'),'29 November – 28 December');
  assert.equal(s.periodText('2026-12-29','2027-01-26'),'29 December 2026 – 25 January 2027');
  assert.equal(s.periodText('2026-12-07','2026-12-08'),'7 December');
});

test('signed text marks money in with + and money out with −',()=>{
  assert.equal(s.signedText('1200'),'+£12.00');
  assert.equal(s.signedText(-450n),'−£4.50');
  assert.equal(s.signedText(0n),'£0.00');
});

test('group by day keeps order and joins same-day rows',()=>{
  const g=s.groupByDay([{date:'2026-12-05',id:1},{date:'2026-12-05T10:00:00Z',id:2},{date:'2026-12-03',id:3}],d=>'H'+d);
  assert.deepEqual(g.map(x=>[x.heading,x.rows.map(r=>r.id)]),[['H2026-12-05',[1,2]],['H2026-12-03',[3]]]);
});
