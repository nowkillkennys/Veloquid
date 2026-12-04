import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {TABS,EVERYTHING_ELSE,APPROVED_REMOVALS,normaliseHash,tabForHash,redirectFor}=loadTs('lib/ui/nav-model.ts');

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
  const expect={dashboard:'home',quickview:'home',accounts:'accounts',accountdetail:'accounts',bankstart:'accounts',addaccount:'accounts',bankmanual:'accounts',connectionmethod:'accounts',bankhandoff:'accounts',monzodirect:'accounts',statementplaceholder:'accounts',transactions:'spending',transactiondetail:'spending',quicktag:'spending',budgets:'spending',reports:'spending',merchants:'spending',tags:'spending',tagrules:'spending',planner:'bills',predictions:'bills',predictionoptions:'bills',plannersettings:'bills',suggestions:'bills',insights:'bills'};
  for(const [h,tab] of Object.entries(expect))assert.equal(tabForHash('#'+h),tab,h);
  assert.equal(tabForHash('#profile'),null);
});
test('peek and menu links all point at hashes',()=>{
  for(const l of [...TABS.flatMap(t=>t.peek),...EVERYTHING_ELSE])if(l.hash)assert.match(l.hash,/^#[a-z]+$/,l.label);
  assert.ok(EVERYTHING_ELSE.some(l=>l.icon==='signout'));
});
test('More and leftover routes redirect',()=>{
  assert.deepEqual(redirectFor('#more'),{hash:'#dashboard',openMenu:true});
  for(const h of ['predictions','predictionoptions','plannersettings','existingprediction'])assert.deepEqual(redirectFor('#'+h),{hash:'#planner',openMenu:false},h);
  assert.equal(redirectFor('#planner'),null);assert.equal(redirectFor('#suggestions'),null);
  assert.equal(redirectFor('#profilewizard'),null);
  assert.equal(redirectFor('#transactions'),null);
});

const LEGACY_ROUTES='dashboard quickview dashboardoptions accounts accountdetail bankstart addaccount bankmanual connectionmethod bankhandoff bankpreview bankreview bankcomplete catalogentry monzodirect statementplaceholder transactions quicktag budgets reports merchants tags tagrules planner predictionoptions plannersettings suggestions insights bankconnections settings help support profilewizard profile loginsettings aisettings'.split(' ');
test('every legacy More-screen route stays reachable or is an approved removal',()=>{
  const reachable=new Set([...TABS.flatMap(t=>[t.hash,...t.peek.map(l=>l.hash)]),...EVERYTHING_ELSE.map(l=>l.hash)].filter(Boolean));
  const more='quickview planner reports tags settings onboarding merchants help support connectionstatus profilewizard reportwelcome feedbackpreview'.split(' ');
  for(const r of more){
    const h='#'+r,red=redirectFor(h);
    const ok=reachable.has(h)||(red&&reachable.has(red.hash))||APPROVED_REMOVALS.includes(r);
    assert.ok(ok,r);
  }
  assert.deepEqual([...APPROVED_REMOVALS].sort(),['feedbackpreview','onboarding']);
});
test('every nav hash is a registered legacy route',()=>{
  for(const l of [...TABS.map(t=>({hash:t.hash})),...TABS.flatMap(t=>t.peek),...EVERYTHING_ELSE])
    if(l.hash)assert.ok(LEGACY_ROUTES.includes(l.hash.slice(1)),l.hash);
});
test('legacy add-account wizard and budget option pages redirect to React screens',()=>{
  for(const h of 'addaccount bankpreview accounttype connectionmethod bankpermissions bankhandoff bankreturn bankdiscovery bankmatching bankmanual bankreview bankcomplete catalogentry'.split(' '))assert.deepEqual(redirectFor('#'+h),{hash:'#bankstart',openMenu:false},h);
  for(const h of ['budgetoptions','presetbudgets','budgetsettings'])assert.deepEqual(redirectFor('#'+h),{hash:'#budgets',openMenu:false},h);
  assert.equal(redirectFor('#bankstart'),null);assert.equal(redirectFor('#statementplaceholder'),null);assert.equal(redirectFor('#budgetdetail?budget=x'),null);
});
