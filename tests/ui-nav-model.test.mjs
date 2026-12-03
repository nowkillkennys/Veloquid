import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {TABS,EVERYTHING_ELSE,normaliseHash,tabForHash,redirectFor}=loadTs('lib/ui/nav-model.ts');

test('four tabs in order, Home has no peek',()=>{
  assert.deepEqual(TABS.map(t=>t.key),['home','accounts','spending','bills']);
  assert.equal(TABS[0].peek.length,0);
  for(const t of TABS.slice(1))assert.ok(t.peek.length>=2,t.key);
});
test('normaliseHash strips detail suffixes and defaults to dashboard',()=>{
  assert.equal(normaliseHash(''),'#dashboard');
  assert.equal(normaliseHash('#'),'#dashboard');
  assert.equal(normaliseHash('#Transactions'),'#transactions');
  assert.equal(normaliseHash('#accountdetail/11111111-1111-4111-8111-111111111111'),'#accountdetail');
  assert.equal(normaliseHash('#planner?x=1'),'#planner');
});
test('every legacy screen maps to exactly one tab',()=>{
  const expect={dashboard:'home',quickview:'home',accounts:'accounts',accountdetail:'accounts',bankstart:'accounts',addaccount:'accounts',bankmanual:'accounts',connectionmethod:'accounts',bankhandoff:'accounts',monzodirect:'accounts',statementplaceholder:'accounts',transactions:'spending',quicktag:'spending',budgets:'spending',reports:'spending',merchants:'spending',tags:'spending',tagrules:'spending',planner:'bills',predictions:'bills',predictionoptions:'bills',plannersettings:'bills',suggestions:'bills',insights:'bills'};
  for(const [h,tab] of Object.entries(expect))assert.equal(tabForHash('#'+h),tab,h);
  assert.equal(tabForHash('#profile'),null);
});
test('peek and menu links all point at hashes',()=>{
  for(const l of [...TABS.flatMap(t=>t.peek),...EVERYTHING_ELSE])if(l.hash)assert.match(l.hash,/^#[a-z]+$/,l.label);
  assert.ok(EVERYTHING_ELSE.some(l=>l.icon==='signout'));
});
test('More and leftover routes redirect',()=>{
  assert.deepEqual(redirectFor('#more'),{hash:'#dashboard',openMenu:true});
  assert.deepEqual(redirectFor('#onboarding'),{hash:'#dashboard',openMenu:false});
  assert.equal(redirectFor('#transactions'),null);
});
