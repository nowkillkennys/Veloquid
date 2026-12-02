import test from 'node:test';import assert from 'node:assert/strict';import {loadTs} from './helpers/load-ts.mjs';
test('Plaid personal production denial stays visible even if readiness flags are set',()=>{
 const keys=['VELOQUID_BANKING_ENVIRONMENT','VELOQUID_BANKING_ENABLED','VELOQUID_BANKING_VERIFIED','VELOQUID_PLAID_ACCESS_CONFIRMED'];const prior=keys.map(k=>process.env[k]);
 try{
  keys.forEach(k=>process.env[k]='true');process.env.VELOQUID_BANKING_ENVIRONMENT='production';
  const {bankingStatus}=loadTs('lib/server/banking/providers.ts',{'./configuration':{BANKING_RELEASE_READY:true,PLAID_PERSONAL_PRODUCTION_ALLOWED:false}});
  const plaid=bankingStatus().providers.find(p=>p.id==='plaid');assert.equal(plaid.enabled,false);assert.equal(plaid.reason,'personal-production-unavailable');
  process.env.VELOQUID_BANKING_ENVIRONMENT='sandbox';assert.equal(bankingStatus().providers.find(p=>p.id==='plaid').enabled,true);
 }finally{keys.forEach((key,i)=>prior[i]===undefined?delete process.env[key]:process.env[key]=prior[i]);}
});
test('Plaid sandbox remains prepared separately without enabling any real feed',()=>{
 const {bankingStatus}=loadTs('lib/server/banking/providers.ts');const plaid=bankingStatus().providers.find(p=>p.id==='plaid');assert.equal(plaid.enabled,false);assert.equal(plaid.reason,'personal-production-unavailable');
});

test('production adapter rejects the personal app before any credential or transport access',()=>{const {configuredAdapter}=loadTs('lib/server/banking/configuration.ts');assert.throws(()=>configuredAdapter('plaid','production'),e=>e.status===503&&e.message.includes('personal app'));});
