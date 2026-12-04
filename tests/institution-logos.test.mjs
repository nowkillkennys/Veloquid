import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {loadTs} from './helpers/load-ts.mjs';
const {institutionLogo}=loadTs('lib/ui/institution-logos.ts');
const expected={'Monzo':'/assets/institution-monzo-logo.svg','Capital One':'/assets/institution-capital-one.png','Capital One UK':'/assets/institution-capital-one.png','Aqua (NewDay)':'/assets/institution-aqua.png','NewDay':'/assets/institution-aqua.png','Lloyds Bank':'/assets/institution-lloyds.png','Starling Bank':'/assets/institution-starlingbank.png','Metro Bank':'/assets/institution-metrobank.png','NatWest':'/assets/institution-natwest.png','TSB':'/assets/institution-tsb.png','Santander':'/assets/institution-santander.png','HSBC':'/assets/institution-hsbc.png','Halifax':'/assets/institution-halifax.png','Barclays':'/assets/institution-barclays.png','Nationwide':'/assets/institution-nationwide.png','Very':'/assets/institution-very.png','JD Williams':'/assets/institution-jd-williams.png','Octopus Energy':'/assets/institution-octopus.png','Apple':'/assets/institution-apple.png'};
test('known institution names resolve to their official logo and the file exists',()=>{
  for(const [n,logo] of Object.entries(expected)){assert.equal(institutionLogo(n),logo,n);assert.equal(existsSync(new URL('../public'+logo,import.meta.url)),true,logo);}
});
test('unknown, manual and empty names have no logo',()=>{
  for(const n of ['Manual','Revolut','',null,undefined])assert.equal(institutionLogo(n),null,String(n));
});
