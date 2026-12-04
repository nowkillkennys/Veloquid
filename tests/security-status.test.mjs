import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {securityRows}=loadTs('lib/settings/security-status.ts');
const get=(rows,k)=>rows.find(r=>r[0]===k)[1];
test('AI row reflects configured/enabled and mentions statement PDFs',()=>{
  assert.match(get(securityRows({configured:false,enabled:true},null),'AI (Gemini)'),/Not configured/);
  assert.match(get(securityRows({configured:true,enabled:false},null),'AI (Gemini)'),/off; nothing is sent/);
  assert.match(get(securityRows({configured:true,enabled:true},null),'AI (Gemini)'),/statement PDFs may be sent/);
  assert.match(get(securityRows(null,null),'AI (Gemini)'),/unavailable/);
});
test('Monzo row and fixed rows',()=>{
  assert.equal(get(securityRows(null,{ready:true,configured:true,connections:[{phase:'connected'}]}),'Monzo direct'),'Connected');
  assert.equal(get(securityRows(null,{ready:true,configured:true,connections:[]}),'Monzo direct'),'Not connected');
  assert.match(get(securityRows(null,{ready:true,configured:false,connections:[]}),'Monzo direct'),/Not configured/);
  assert.equal(get(securityRows(null,null),'Bank feeds (open banking)'),'Not configured');
});
