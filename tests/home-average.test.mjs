import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {sixMonthSpend}=loadTs('lib/home/average.ts');
const {tagMap}=loadTs('lib/home/spending.ts');
const {redirectFor,EVERYTHING_ELSE}=loadTs('lib/ui/nav-model.ts');
const tags=tagMap([]);
const tx=(date,amountMinor,o={})=>({id:date+amountMinor,name:'x',date,amountMinor:String(amountMinor),account:null,tagId:'tag-2',...o});
test('six calendar months, refunds net off, transfers/excluded/income ignored, mean over six (matches legacy Quick View)',()=>{
  const r=sixMonthSpend([tx('2026-12-02',-1000),tx('2026-12-03',300),tx('2026-11-01',-600),tx('2026-10-01',-5000,{transferId:'t'}),tx('2026-10-02',-700,{excludeFromReports:true}),tx('2026-09-01',2000,{tagId:'tag-0'}),tx('2026-06-30',-9999),tx('2026-07-01',-1200)],tags,'2026-12');
  assert.deepEqual(r.months.map(m=>m.month),['2026-07','2026-08','2026-09','2026-10','2026-11','2026-12']);
  assert.deepEqual(r.months.map(m=>m.minor),[1200n,0n,0n,0n,600n,700n]);
  assert.equal(r.meanMinor,2500n/6n);
});
test('Quick View redirects to Home and is no longer in the menu',()=>{
  assert.deepEqual(redirectFor('#quickview'),{hash:'#dashboard',openMenu:false});
  assert.ok(!EVERYTHING_ELSE.some(l=>l.hash==='#quickview'));
});
