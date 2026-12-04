import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {buildCatalogue,search,defaultTypeFor,defaultNameFor,isLive,kindForType,isDebtType,ADD_TYPES}=loadTs('lib/accounts/catalogue.ts');
const cat=buildCatalogue([{id:'11111111-1111-4111-8111-111111111111',name:'Credit Union',kind:'savings'},{id:'22222222-2222-4222-8222-222222222222',name:'Odd',kind:'weird'}]);
test('catalogue has legacy and custom institutions',()=>{
  for(const n of ['Monzo','Capital One','Aqua (NewDay)','Very','JD Williams','Octopus Energy','Apple','Barclays']) assert.ok(cat.some(c=>c.name===n),n);
  assert.equal(cat.find(c=>c.name==='Credit Union').custom,true);
  assert.equal(cat.find(c=>c.name==='Odd').kind,'other');
});
test('search matches names; Monzo live and first',()=>{
  assert.deepEqual(search(cat,'capital').map(c=>c.name),['Capital One']);
  assert.equal(search(cat,'').length,6); assert.equal(search(cat,'')[0].name,'Monzo');
  assert.equal(isLive(cat.find(c=>c.name==='Monzo')),true); assert.equal(isLive(cat.find(c=>c.name==='Barclays')),false);
  assert.deepEqual(search(cat,'zzzz'),[]);
});
test('3+ char queries match kind',()=>{
  const names=search(cat,'catalogue').map(c=>c.name); assert.ok(names.includes('Very')&&names.includes('JD Williams'));
  assert.ok(!search(cat,'ca').some(c=>c.name==='Very'));
});
test('default type and name per kind',()=>{
  assert.equal(defaultTypeFor({kind:'card'}),'Credit card'); assert.equal(defaultTypeFor({kind:'catalogue'}),'Catalogue / retail credit');
  assert.equal(defaultTypeFor({kind:'other'}),'Other account'); assert.equal(defaultTypeFor({kind:'bank'}),'Current account');
  assert.equal(defaultNameFor({name:'Aqua',kind:'card'}),'Aqua credit card'); assert.equal(defaultNameFor({name:'Apple',kind:'other'}),'Apple account'); assert.equal(defaultNameFor({name:'HSBC',kind:'bank'}),'HSBC current account');
});
test('type to kind mapping matches the server',()=>{
  assert.equal(kindForType('Store card'),'catalogue'); assert.equal(kindForType('Other credit account'),'loan'); assert.equal(kindForType('Other account'),'cash');
  assert.equal(isDebtType('Credit card'),true); assert.equal(isDebtType('Savings account'),false); assert.equal(ADD_TYPES.length,9);
});
const cx=loadTs('lib/accounts/catalogue.ts');
test('browse-all groups by kind, alphabetical, filterable',()=>{
  const g=cx.groupCatalogue(cat,'');
  assert.deepEqual(g.map(x=>x.kind),['bank','card','catalogue','savings','other']);
  const banks=g[0].items.map(i=>i.name);assert.deepEqual(banks,[...banks].sort((a,b)=>a.localeCompare(b)));
  assert.ok(g.find(x=>x.kind==='savings').items.some(i=>i.name==='Credit Union'));
  assert.deepEqual(cx.groupCatalogue(cat,'','card').map(x=>x.kind),['card']);
  assert.deepEqual(cx.groupCatalogue(cat,'barc').flatMap(x=>x.items.map(i=>i.name)),['Barclays']);
  assert.deepEqual(cx.groupCatalogue(cat,'zzzz'),[]);
});
test('custom institution names are unique and bounded',()=>{
  assert.equal(cx.institutionNameProblem(cat,'My Credit Union'),null);
  assert.ok(cx.institutionNameProblem(cat,'  barclays '));
  assert.ok(cx.institutionNameProblem(cat,''));
  assert.ok(cx.institutionNameProblem(cat,'x'.repeat(61)));
  const own=cat.find(c=>c.name==='Credit Union');assert.equal(cx.institutionNameProblem(cat,'credit union',own.key),null);
});
