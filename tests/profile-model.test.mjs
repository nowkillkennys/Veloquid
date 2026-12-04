import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const m=loadTs('lib/settings/model.ts');
const ev=(id,date,o={})=>({id,name:id,amountMinor:'-1000',date,account:null,paid:false,...o});

test('salary pence become a plain decimal and validate like the server',()=>{
  assert.equal(m.decimal(null),'');assert.equal(m.decimal('3000050'),'30000.50');assert.equal(m.decimal('5'),'0.05');
  for(const ok of ['','0','30000','30000.5','10000000','0.01'])assert.equal(m.salaryValid(ok),true,ok);
  for(const bad of ['-1','1.234','10000000.01','abc','01','123456789','1,000'])assert.equal(m.salaryValid(bad),false,bad);
});
test('profile maps from the server and back to the accepted body',()=>{
  assert.deepEqual(m.profileFromServer(null),m.EMPTY_PROFILE);
  const f=m.profileFromServer({firstName:'Sam',pronoun:'She',salaryMinor:'2500000',goal:'Save money'});
  assert.deepEqual(f,{firstName:'Sam',pronoun:'She',salary:'25000.00',goal:'Save money'});
  assert.deepEqual(m.profileBody({...f,firstName:' Sam '}),{firstName:'Sam',pronoun:'She',salary:'25000.00',goal:'Save money'});
});
test('wizard answers: skip clears only that answer, bad salary blocks',()=>{
  const f={firstName:'Sam',pronoun:'He',salary:'10',goal:'Other goal'};
  assert.deepEqual(m.wizardAnswer(f,1,'ignored',true).form,{...f,pronoun:''});
  assert.equal(m.wizardAnswer(f,2,'1.234',false).error,m.SALARY_ERROR);
  assert.equal(m.wizardAnswer(f,2,' 42000 ',false).form.salary,'42000');
  assert.equal(m.wizardAnswer(f,0,'  Alex ',false).form.firstName,'Alex');
});
test('password problems match the server rules',()=>{
  assert.equal(m.passwordProblem('old','a-long-new-pass','different'),'New passwords do not match.');
  assert.match(m.passwordProblem('old','short','short'),/12–128/);
  assert.match(m.passwordProblem('same-password-1','same-password-1','same-password-1'),/different new password/);
  assert.equal(m.passwordProblem('old','a-long-new-pass','a-long-new-pass'),null);
});
test('reminders are unpaid events due within seven days, overdue included',()=>{
  const rows=m.dueReminders([ev('a','2026-12-10'),ev('b','2026-12-03'),ev('c','2026-12-20'),ev('d','2026-12-04',{paid:true}),ev('e','2026-12-11')],'2026-12-04');
  assert.deepEqual(rows.map(r=>r.id),['b','a','e']);
});
test('subscriptions group series and use the next unpaid occurrence',()=>{
  const rows=m.subscriptionSeries([ev('o','2026-12-01',{frequency:'One-off'}),ev('n','2026-12-01'),
    ev('s1','2026-11-01',{frequency:'Monthly',seriesId:'S',paid:true}),ev('s2','2026-12-01',{frequency:'Monthly',seriesId:'S'}),
    ev('t1','2026-10-01',{frequency:'Weekly',paid:true})]);
  assert.equal(rows.length,2);
  const s=rows.find(r=>r.id==='S');assert.equal(s.next,'2026-12-01');assert.equal(s.allPaid,false);
  assert.equal(rows.find(r=>r.id==='t1').allPaid,true);
});
test('dashboard selection helpers keep order and toggle all',()=>{
  assert.deepEqual(m.toggleAll(['a','b'],['a']),['a','b']);assert.deepEqual(m.toggleAll(['a','b'],['a','b']),[]);
  assert.deepEqual(m.orderedSelection(['a','b','c'],['c','a','zzz']),['a','c']);
});
test('settings routes are recognised',()=>{
  for(const r of ['settings','loginsettings','profilewizard','dashboardoptions'])assert.equal(m.isSettingsRoute(r),true);
  assert.equal(m.isSettingsRoute('accountmatching'),false);assert.equal(m.isSettingsRoute('onboarding'),false);
});
