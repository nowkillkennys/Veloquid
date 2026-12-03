import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {loadTs} from './helpers/load-ts.mjs';
const {institutionLogo}=loadTs('lib/ui/institution-logos.ts');
const legacy=(()=>{const w={};vm.runInNewContext(readFileSync(new URL('../ui/institution-logos.js',import.meta.url),'utf8'),{window:w});return w.veloquidInstitutionLogo;})();
const names=['Monzo','monzo-direct','Capital One','Capital One UK','Aqua (NewDay)','NewDay','Lloyds Bank','Starling Bank','Metro Bank','NatWest','TSB','Santander','HSBC','Halifax','Barclays','Nationwide','Very','JD Williams','Octopus Energy','Apple','Revolut','Manual','',null];
test('TS port matches the legacy lookup for every known name (with a leading /)',()=>{
  for(const n of names){const l=legacy(n);assert.equal(institutionLogo(n),l?'/'+l:null,String(n));}
});
