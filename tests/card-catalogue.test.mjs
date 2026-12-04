import test from 'node:test';import assert from 'node:assert/strict';import {existsSync} from 'node:fs';
import {loadTs} from './helpers/load-ts.mjs';
const {buildCatalogue,search,isLive,defaultTypeFor}=loadTs('lib/accounts/catalogue.ts');
const {institutionLogo}=loadTs('lib/ui/institution-logos.ts');
const catalogue=buildCatalogue([]);
test('Capital One and Aqua/NewDay are visible searchable card institutions with available icons',()=>{
 for(const q of ['capital one','aqua','newday']){const found=search(catalogue,q);assert.ok(found.length,q);const bank=found[0];assert.equal(bank.kind,'card',q);assert.equal(defaultTypeFor(bank),'Credit card');
  const logo=institutionLogo(bank.name);assert.ok(logo,q);assert.equal(existsSync(new URL('../public'+logo,import.meta.url)),true,logo);}
});
test('Monzo is the one live institution and is offered first; other institutions are manual entry',()=>{
 const monzo=search(catalogue,'monzo');assert.equal(monzo[0].name,'Monzo');assert.equal(isLive(monzo[0]),true);
 assert.equal(catalogue.filter(isLive).length,1);assert.equal(search(catalogue,'')[0].name,'Monzo');
});
test('known card providers pre-select the credit card type; Monzo stays a current account',()=>{
 for(const n of ['Capital One','Aqua (NewDay)'])assert.equal(defaultTypeFor(catalogue.find(c=>c.name===n)),'Credit card',n);
 assert.equal(defaultTypeFor(catalogue.find(c=>c.name==='Monzo')),'Current account');
});
