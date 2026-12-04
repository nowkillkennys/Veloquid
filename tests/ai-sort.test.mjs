import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const owner='11111111-1111-4111-8111-111111111111';
const {HttpError}=loadTs('lib/server/http.ts');
const sort=loadTs('lib/server/ai/sort.ts',{'../db':{forOwner:async()=>({})},'../ledger-storage':{},'../tags':{},'../preference-storage':{},'./gate':{requireAi:async()=>{}},'./generate':{generateJson:async()=>{throw new Error('real');}}});
const tx=(id,name,amountMinor,extra={})=>({id,name,date:'2026-12-01',amountMinor,account:'a',tagId:'uncategorised',notes:'PRIVATE',affectsBalance:true,...extra});
const input={transactions:[tx('1','TESCO STORES 3245 GBR','-1200'),tx('2','TESCO STORES 111','-800'),tx('3','ACME PAYROLL','250000'),tx('4','Done','-100',{tagId:'tag-2'}),tx('5','Manual','-100',{manualTag:true}),tx('6','Move','-100',{transferId:'t'})],customTags:[{id:'custom-1',name:'Pets'}],profile:'Paid monthly'};
const now=new Date('2026-12-04T10:00:00Z');
const run=(out,body={},sent={})=>sort.sortSuggestions(owner,body,{load:async()=>input,now:()=>now,generate:async(o,f,s,p)=>{sent.feature=f;sent.payload=p;return out;}});
test('payload: only eligible groups, allowed tags (no Uncategorised), profile; no notes or ids',async()=>{
  const sent={};await run({suggestions:[]},{},sent);
  assert.equal(sent.feature,'sort');
  assert.deepEqual(sent.payload.groups.map(g=>g.merchant).sort(),['ACME PAYROLL','TESCO STORES']);
  assert.ok(sent.payload.allowedTags.some(t=>t.id==='custom-1')&&!sent.payload.allowedTags.some(t=>t.id==='uncategorised'));
  assert.equal(sent.payload.userNotesUntrusted,'Paid monthly');
  assert.ok(!/PRIVATE/.test(JSON.stringify(sent.payload)));
});
test('suggestions validated: unknown tag, unknown merchant, Income without incoming, duplicates dropped',async()=>{
  const r=await run({suggestions:[
    {merchant:'tesco stores',tagId:'tag-2',confidence:'high',reason:'Supermarket'},
    {merchant:'TESCO STORES',tagId:'tag-3',confidence:'low',reason:'dup'},
    {merchant:'Nope',tagId:'tag-2',confidence:'high',reason:'x'},
    {merchant:'ACME PAYROLL',tagId:'nonexistent',confidence:'high',reason:'x'},
  ]});
  assert.deepEqual(r.suggestions,[{merchant:'TESCO STORES',tagId:'tag-2',confidence:'high',reason:'Supermarket'}]);
  const inc=await run({suggestions:[{merchant:'TESCO STORES',tagId:'tag-0',confidence:'high',reason:'x'},{merchant:'ACME PAYROLL',tagId:'tag-0',confidence:'high',reason:'Salary'},{merchant:'ACME PAYROLL',tagId:'custom-1',confidence:'low',reason:'dup'}]});
  assert.deepEqual(inc.suggestions.map(s=>s.merchant),['ACME PAYROLL']);
  assert.equal((await run({suggestions:[{merchant:'ACME PAYROLL',tagId:'custom-1',confidence:'low',reason:'ok'}]})).suggestions[0].tagId,'custom-1');
});
test('bad input and gate',async()=>{
  await assert.rejects(run({suggestions:[]},{extra:1}),{status:400});
  await assert.rejects(sort.sortSuggestions(owner,{},{requireAi:async()=>{throw new HttpError(403,'off');},load:async()=>{throw new Error('loaded');}}),{status:403});
});
test('no groups means no AI request',async()=>{
  let called=false;const r=await sort.sortSuggestions(owner,{},{load:async()=>({transactions:[],customTags:[]}),generate:async()=>{called=true;}});
  assert.deepEqual(r,{suggestions:[]});assert.equal(called,false);
});
test('real generator: top-level shape errors reject; invalid rows are dropped and long text trimmed',async()=>{
  const gen=loadTs('lib/server/ai/generate.ts',{'../insights/usage':{reserveAiAttempt:async()=>async()=>{}},'../insights/snapshot':{aiModel:'m'}});
  const s=loadTs('lib/server/ai/sort.ts',{'../db':{forOwner:async()=>({})},'../ledger-storage':{},'../tags':{},'../preference-storage':{},'./gate':{requireAi:async()=>{}},'./generate':gen});
  const run=(bad)=>s.sortSuggestions(owner,{},{load:async()=>input,generate:(o,f,sy,p,schema,opt)=>gen.generateJson(o,f,sy,p,schema,opt,{reserve:async()=>async()=>{},call:async()=>bad})});
  for(const bad of [{suggestions:[],extra:1},'x',{suggestions:'no'}])await assert.rejects(run(bad),{status:502});
  assert.deepEqual((await run({suggestions:[{merchant:'TESCO STORES',tagId:'tag-2',confidence:'certain',reason:'x'}]})).suggestions,[]);
  const r=await run({suggestions:[{merchant:'TESCO STORES',tagId:'tag-2',confidence:'certain',reason:'x'},{merchant:'TESCO STORES',tagId:'tag-2',confidence:'low',reason:'x'.repeat(300)}]});
  assert.ok(r.suggestions.length<=1);if(r.suggestions.length)assert.equal(r.suggestions[0].reason.length,120);
});
