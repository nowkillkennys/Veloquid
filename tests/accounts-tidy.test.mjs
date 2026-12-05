import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const t=loadTs('lib/accounts/tidy.ts');

test('bank initials come from the first name that has words',()=>{
  assert.equal(t.bankInitials('Starling Bank'),'SB');
  assert.equal(t.bankInitials('','cash wallet'),'CW');
  assert.equal(t.bankInitials(null,'Endute'),'E');
  assert.equal(t.bankInitials('  ','—'),'?');
});

test('debt facts are one comma line, only for cards and loans',()=>{
  assert.equal(t.debtFacts({kind:'credit_card',limitMinor:'100000',paymentMinor:'2500',due:'2026-12-03'}),'Limit £1,000.00, minimum £25.00, due 3 Dec');
  assert.equal(t.debtFacts({kind:'loan',limitMinor:null,paymentMinor:'2500'}),'Minimum £25.00');
  assert.equal(t.debtFacts({kind:'credit_card'}),'');
  assert.equal(t.debtFacts({kind:'current',limitMinor:'50000'}),'','an overdraft is not shown as a debt fact on the row');
  assert.doesNotMatch(t.debtFacts({kind:'credit_card',limitMinor:'1',paymentMinor:'1',due:'2026-01-01'}),/·/);
});

test('status line: updated time, in credit and not in totals, comma joined',()=>{
  const now=new Date('2026-12-05T12:00:00Z');
  assert.equal(t.accountStatusLine({kind:'current',signedMinor:'100',balanceObservedAt:'2026-12-05T07:00:00Z'},now),'Updated 5 h ago');
  assert.equal(t.accountStatusLine({kind:'credit_card',signedMinor:'500',balanceObservedAt:'2026-12-05T11:30:00Z',included:false},now),'Updated 30 min ago, in credit, not in totals');
  assert.equal(t.accountStatusLine({kind:'credit_card',signedMinor:'-500'},now),'');
  assert.equal(t.accountStatusLine({kind:'savings',signedMinor:'0',included:false},now),'Not in totals');
});

test('balance wording says owed, in credit or balance',()=>{
  assert.equal(t.balanceWording({kind:'credit_card',signedMinor:'-500'}),'Amount owed');
  assert.equal(t.balanceWording({kind:'loan',signedMinor:'500'}),'In credit');
  assert.equal(t.balanceWording({kind:'credit_card',signedMinor:'0'}),'Nothing owed');
  assert.equal(t.balanceWording({kind:'current',signedMinor:'-500'}),'Balance');
});
