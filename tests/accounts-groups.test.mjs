import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {groupAccounts,accountTotals,isDebtKind}=loadTs('lib/accounts/groups.ts');
const acc=(id,kind,signedMinor,extra={})=>({id,name:id,provider:'P',kind,signedMinor:String(signedMinor),...extra});
const list=[
  acc('monzo','current',128640,{provider:'Monzo'}),
  acc('rent','savings',2000,{parentAccountId:'monzo'}),
  acc('isa','savings',62000,{parentAccountId:'monzo'}),
  acc('nationwide','savings',50000),
  acc('orphan','savings',100,{parentAccountId:'gone'}),
  acc('cap1','credit_card',-25000,{provider:'Capital One'}),
  acc('aqua','credit_card',-40000,{included:false}),
  acc('cash','cash',1500),
];
test('debt kinds',()=>{for(const k of ['credit_card','catalogue','loan','mortgage'])assert.ok(isDebtKind(k));assert.ok(!isDebtKind('current'));});
test('groups nest pots under their parent and keep order',()=>{
  const g=groupAccounts(list);
  assert.deepEqual(g.current.map(c=>[c.account.id,c.pots.map(p=>p.id),c.potsMinor]),[['monzo',['rent','isa'],64000n]]);
  assert.deepEqual(g.savings.map(a=>a.id),['nationwide','orphan']);
  assert.deepEqual(g.debts.map(a=>a.id),['cap1','aqua']);
  assert.deepEqual(g.other.map(a=>a.id),['cash']);
});
test('totals match the legacy positive/negative rule (included only, pots count)',()=>{
  assert.deepEqual(accountTotals(list),{positiveMinor:244240n,negativeMinor:-25000n,netMinor:219240n});
});
