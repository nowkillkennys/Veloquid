import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {detectRecurring,merchantOf,normalName}=loadTs('lib/home/recurring.ts');
const tx=(name,date,amountMinor,extra={})=>({id:name+date,name,date,amountMinor:String(amountMinor),account:'a1',tagId:'uncategorised',...extra});
test('merchantOf drops trailing location/reference tokens',()=>{
  assert.equal(merchantOf('TESCO STORES 3245 GBR'),'TESCO STORES');
  assert.equal(normalName('  Tesco—Stores '),'tesco stores');
});
test('detects monthly outgoings and fortnightly income; ignores planned and noisy groups',()=>{
  const rows=[
    tx('NETFLIX','2026-09-03',-1099),tx('NETFLIX','2026-10-03',-1099),tx('NETFLIX','2026-11-03',-1099),
    tx('DWP ESA','2026-11-11',25040),tx('DWP ESA','2026-11-25',25040),
    tx('GYM','2026-10-01',-2000),tx('GYM','2026-11-01',-5000),            // amount varies too much
    tx('RENT','2026-10-01',-2000),tx('RENT','2026-11-01',-2000),          // already planned
    tx('POT','2026-10-01',-100,{bankMovement:{kind:'pot_transfer',potName:'P'}}),tx('POT','2026-11-01',-100,{bankMovement:{kind:'pot_transfer',potName:'P'}}),
  ];
  const found=detectRecurring(rows,['Rent']);
  assert.deepEqual(found.map(f=>[f.name,f.frequency,f.direction,f.next,f.amountMinor]),[
    ['NETFLIX','Monthly','out','2026-12-04','-1099'],
    ['DWP ESA','Fortnightly','in','2026-12-09','25040'],
  ].sort((a,b)=>a[3].localeCompare(b[3])));
});
