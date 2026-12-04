import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {buildAccountsCreate,poundsFromMinor,buildAccountUpdate,buildAccountRemove,percentToBps}=loadTs('lib/client/account-update.ts');
const card={id:'a1',version:3,name:'Capital One',provider:'Capital One',kind:'credit_card',balanceMinor:'25000',signedMinor:'-25000',included:true,limitMinor:'100000',paymentMinor:'2500',due:'2026-12-18',displayType:'Credit card'};
const rates=[{kind:'purchase',annualRateBps:3034}];
test('poundsFromMinor',()=>{
  assert.equal(poundsFromMinor('25000'),'250.00'); assert.equal(poundsFromMinor('5'),'0.05'); assert.equal(poundsFromMinor(null),null);
});
test('buildAccountUpdate full',()=>{
  assert.deepEqual(buildAccountUpdate(card,{rates,ratesSource:'Statement Nov 2026'}),{action:'account.update',id:'a1',version:3,account:{name:'Capital One',provider:'Capital One',kind:'credit_card',balance:'250.00',included:true,limit:'1000.00',payment:'25.00',due:'2026-12-18',displayType:'Credit card',rates,ratesSource:'Statement Nov 2026'}});
});
test('buildAccountUpdate omits absent fields',()=>{
  const {limitMinor,paymentMinor,due,displayType,...bare}=card;
  const u=buildAccountUpdate(bare,{rates});
  for(const k of ['limit','payment','due','displayType','ratesSource']) assert.equal(k in u.account,false,k);
  assert.deepEqual(u.account.rates,rates);
});
test('percentToBps',()=>{
  assert.equal(percentToBps('30.34'),3034); assert.equal(percentToBps('30.340'),3034); assert.equal(percentToBps('0'),0); assert.equal(percentToBps('2.75'),275); assert.equal(percentToBps('29.9'),2990);
  assert.throws(()=>percentToBps('30.345'),/2 decimal places/); assert.throws(()=>percentToBps('abc'));
});
test('edit name only keeps other fields and omits rates',()=>{
  const u=buildAccountUpdate({...card,rates},{name:'Renamed'});
  assert.deepEqual(u,{action:'account.update',id:'a1',version:3,account:{name:'Renamed',provider:'Capital One',kind:'credit_card',balance:'250.00',included:true,limit:'1000.00',payment:'25.00',due:'2026-12-18',displayType:'Credit card'}});
  assert.equal('rates' in u.account,false); assert.equal('ratesSource' in u.account,false);
});
test('edit balance uses typed pounds',()=>{
  assert.equal(buildAccountUpdate(card,{balance:'-12.50'}).account.balance,'-12.50');
});
test('buildAccountRemove',()=>{
  assert.deepEqual(buildAccountRemove(card),{action:'account.remove',id:'a1',version:3});
});

test('dirty-only changes leave undefined keys at stored values',()=>{
  const u=buildAccountUpdate(card,{name:'X',limit:undefined,payment:undefined,due:undefined});
  assert.equal(u.account.limit,'1000.00'); assert.equal(u.account.payment,'25.00'); assert.equal(u.account.due,'2026-12-18');
});

test('accounts.create for a credit card owing 250 matches the legacy payload (server stores 250 owed)',()=>{
  const u=buildAccountsCreate({name:'Aqua credit card',provider:'Aqua (NewDay)',displayType:'Credit card',kind:'credit_card',balance:'250'});
  assert.deepEqual(u,{action:'accounts.create',accounts:[{name:'Aqua credit card',provider:'Aqua (NewDay)',displayType:'Credit card',kind:'credit_card',balance:'250',included:true,limit:null,payment:null,due:''}]});
  assert.equal(buildAccountsCreate({name:'x',provider:'',displayType:'Other account',kind:'cash',balance:'1'}).accounts[0].provider,'Manual');
});
test('create carries optional limit, payment, due and included',()=>{
  const a=buildAccountsCreate({name:'Very',provider:'Very',displayType:'Catalogue / retail credit',kind:'catalogue',balance:'120.50',included:false,limit:'500',payment:' 25.00 ',due:'2026-12-20'}).accounts[0];
  assert.deepEqual([a.included,a.limit,a.payment,a.due],[false,'500','25.00','2026-12-20']);
  const d=buildAccountsCreate({name:'x',provider:'',displayType:'Other account',kind:'cash',balance:'1'}).accounts[0];
  assert.deepEqual([d.included,d.limit,d.payment,d.due],[true,null,null,'']);
});
