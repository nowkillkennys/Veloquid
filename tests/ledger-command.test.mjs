import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {buildTransactionUpdate,buildTransactionTags,buildTransactionRemove,potFor,paidFrom}=loadTs('lib/client/ledger-command.ts');
const tx={id:'t1',name:'Tesco',date:'2026-11-30',amountMinor:'-1250',account:'a1',tagId:'tag-2',notes:'Weekly shop',affectsBalance:true,excludeFromReports:false,manualTag:true};
test('update sends full field set with signed pounds',()=>{
  assert.deepEqual(buildTransactionUpdate(tx,7),{action:'transaction.update',id:'t1',version:7,transaction:{name:'Tesco',date:'2026-11-30',amount:'-12.50',account:'a1',tagId:'tag-2',notes:'Weekly shop',affectsBalance:true,excludeFromReports:false}});
});
test('update applies only the given changes',()=>{
  const u=buildTransactionUpdate(tx,7,{amount:'-13.00',notes:undefined,tagId:'tag-1'});
  assert.equal(u.transaction.amount,'-13.00'); assert.equal(u.transaction.tagId,'tag-1'); assert.equal(u.transaction.notes,'Weekly shop'); assert.equal(u.transaction.name,'Tesco');
});
test('update defaults missing notes and unassigned accounts do not post',()=>{
  const u=buildTransactionUpdate({...tx,notes:undefined,account:null,affectsBalance:true},1);
  assert.equal(u.transaction.notes,''); assert.equal(u.transaction.account,null); assert.equal(u.transaction.affectsBalance,false);
  assert.equal(buildTransactionUpdate({...tx,affectsBalance:undefined},1).transaction.affectsBalance,false);
});
test('only server-allowed transaction fields are sent',()=>{
  const allowed=['name','date','amount','account','tagId','notes','affectsBalance','excludeFromReports'];
  assert.deepEqual(Object.keys(buildTransactionUpdate({...tx,transferId:'x',manualTag:true},1).transaction).sort(),[...allowed].sort());
});
test('tags and remove commands',()=>{
  assert.deepEqual(buildTransactionTags(['t1'],'tag-4',3),{action:'transaction.tags',version:3,ids:['t1'],tagId:'tag-4'});
  assert.deepEqual(buildTransactionRemove('t1',3),{action:'transaction.remove',id:'t1',version:3});
});
const pot={id:'p1',name:'Pot',date:'2026-11-30',amountMinor:'1250',account:'a1',tagId:'uncategorised',bankMovement:{kind:'pot_transfer',potName:'Holiday'}};
const buy={id:'t2',name:'Cafe',date:'2026-11-30',amountMinor:'-1250',account:'a1',tagId:'tag-5'};
test('potFor and paidFrom match opposite amount, day and account',()=>{
  assert.equal(potFor(buy,[buy,pot]),'Holiday');
  assert.equal(potFor(buy,[buy,{...pot,date:'2026-11-29'}]),null);
  assert.equal(potFor({...buy,transferId:'x'},[pot]),null);
  assert.equal(potFor(pot,[pot]),null);
  assert.equal(paidFrom(pot,[buy,pot]).id,'t2');
  assert.equal(paidFrom(buy,[buy,pot]),null);
});
