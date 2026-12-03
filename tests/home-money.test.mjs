import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {formatMinor,sumMinor,relativeTime}=loadTs('lib/home/money.ts');
test('formats pence with £, grouping and a true minus sign',()=>{
  assert.equal(formatMinor(123456n),'£1,234.56');
  assert.equal(formatMinor('-2500'),'−£25.00');
  assert.equal(formatMinor(5n),'£0.05');
  assert.equal(formatMinor(0n),'£0.00');
  assert.equal(formatMinor('-100000000'),'−£1,000,000.00');
});
test('sums decimal strings and bigints exactly',()=>{
  assert.equal(sumMinor(['10','-3',7n]),14n);
  assert.equal(sumMinor([]),0n);
});
test('relativeTime gives friendly freshness text',()=>{
  const now=new Date('2026-12-05T12:00:00Z');
  assert.equal(relativeTime('2026-12-05T11:59:40Z',now),'just now');
  assert.equal(relativeTime('2026-12-05T11:55:00Z',now),'5 min ago');
  assert.equal(relativeTime('2026-12-05T10:00:00Z',now),'2 h ago');
  assert.equal(relativeTime('2026-12-03T09:00:00Z',now),'3 Dec');
});
