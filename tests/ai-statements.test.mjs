import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const owner='11111111-1111-4111-8111-111111111111';
let released=0,calls=[];
const reserve=async()=>()=>{released++;};
const gen=loadTs('lib/server/ai/generate.ts',{'../insights/usage':{reserveAiAttempt:reserve},'../insights/snapshot':{aiModel:'test-model'}});
const st=loadTs('lib/server/ai/statement.ts',{'./gate':{aiDecision:async()=>'ok'},'./generate':gen});
const good={closing:{date:'2026-11-06',balance:'1234.50',limit:'5000',minimumPayment:'25',dueDate:'2026-12-01'},transactions:[{date:'2026-10-20',description:'TESCO STORES',amount:'-12.34'}],rates:[{kind:'purchase',aprPercent:24.9,promoAprPercent:null,promoEndsOn:null,feePercent:null,minimumFeePounds:null,label:null},{kind:'cash',aprPercent:29.95,promoAprPercent:null,promoEndsOn:null,feePercent:3,minimumFeePounds:'3.00',label:null}]};
const deps=(out,decision='ok')=>({decision:async()=>decision,generate:(o,f,s,p,schema,opt)=>(gen.clearAiFeatureUse(),gen.generateJson)(o,f,s,p,schema,opt,{reserve,call:async(sys,prompt,sch,max,signal,file)=>{calls.push({sys,prompt,file});return typeof out==='function'?out():out;}})});
const pdf=(extra='')=>Buffer.from('%PDF-1.7\n'+extra+'\n%%EOF');
test('gate refusal makes no model call',async()=>{
  for(const d of ['off','unconfigured']){calls=[];const r=await st.readStatementWithAi(owner,{bytes:pdf(),password:'',text:'t'},deps(good,d));assert.deepEqual(r,{status:'off'});assert.equal(calls.length,0);}
});
test('unprotected PDF is sent inline as application/pdf with no password or local text',async()=>{
  calls=[];const bytes=pdf('body');
  const r=await st.readStatementWithAi(owner,{bytes,password:'',text:'EXTRACTED SECRET TEXT'},deps(good));
  assert.equal(r.status,'ok');assert.equal(r.mode,'pdf');
  assert.equal(calls.length,1);assert.equal(calls[0].file.mediaType,'application/pdf');assert.ok(calls[0].file.data.equals(bytes));
  assert.ok(!calls[0].prompt.includes('EXTRACTED SECRET'));
  assert.equal(r.suggestions.purchaseApr,'24.90');
  assert.deepEqual(r.suggestions.rates[1],{kind:'cash',annualRateBps:2995,feeBps:300,feeMinMinor:'300'});
});
test('protected PDF (password or /Encrypt) never sends PDF bytes or the password, only local text',async()=>{
  for(const [password,bytes] of [['hunter2secret',pdf()],['',pdf('/Encrypt 5 0 R')]]){
    calls=[];const r=await st.readStatementWithAi(owner,{bytes,password,text:'closing balance 12.00'},deps(good));
    assert.equal(r.status,'ok');assert.equal(r.mode,'text');
    assert.equal(calls[0].file,undefined);
    const all=JSON.stringify(calls[0]);assert.ok(!all.includes('hunter2secret'));assert.ok(all.includes('closing balance 12.00'));
  }
});
test('oversize PDF skips AI without a call; no text skips for protected',async()=>{
  calls=[];const big=Buffer.alloc(5*1024*1024+1,65);big.write('%PDF-1.7');
  assert.equal((await st.readStatementWithAi(owner,{bytes:big,password:'',text:'t'},deps(good))).status,'skipped');
  assert.equal((await st.readStatementWithAi(owner,{bytes:pdf(),password:'x',text:''},deps(good))).status,'skipped');
  assert.equal(calls.length,0);
});
test('invalid or extra model output is rejected (failed), never throws, attempt released',async()=>{
  const bads=[{...good,extra:1},'text',null,{...good,transactions:'x'}];
  for(const bad of bads){released=0;const r=await st.readStatementWithAi(owner,{bytes:pdf(),password:'',text:''},deps(bad));assert.deepEqual(r,{status:'failed'},JSON.stringify(bad));assert.equal(released,1);}
});
test('provider failure is a soft failure and metadata is statement-only',async()=>{
  const r=await st.readStatementWithAi(owner,{bytes:pdf(),password:'',text:''},deps(()=>{throw new Error('boom');}));
  assert.deepEqual(r,{status:'failed'});
  const rec=gen.recentAiRequests(owner);assert.ok(rec.some(x=>x.feature==='statement'&&x.ok===false));assert.ok(rec.every(x=>Object.keys(x).sort().join()==='at,feature,ok'));
});
test('suggestions are plain data: the module has no save path',async()=>{
  const r=await st.readStatementWithAi(owner,{bytes:pdf(),password:'',text:''},deps(good));
  assert.deepEqual(Object.keys(r).sort(),['mode','status','suggestions']);
  assert.deepEqual(Object.keys(r.suggestions).sort(),['closing','purchaseApr','rates','transactions']);
});
test('rates that break the normal rate rules are dropped',async()=>{
  const bad={...good,rates:[{kind:'other',aprPercent:null,promoAprPercent:null,promoEndsOn:null,feePercent:null,minimumFeePounds:null,label:null},good.rates[0]]};
  const r=await st.readStatementWithAi(owner,{bytes:pdf(),password:'',text:''},deps(bad));
  assert.deepEqual(r.suggestions.rates.map(x=>x.kind),['purchase']);
});
test('rates proposal hand-off validates and is single use',()=>{
  const p=loadTs('lib/ai/rates-proposal.ts');const id='22222222-2222-4222-8222-222222222222';
  assert.equal(p.offerRatesProposal({accountId:id,rates:[{kind:'purchase',annualRateBps:2490}],source:'AI'}),true);
  assert.equal(p.takeRatesProposal('33333333-3333-4333-8333-333333333333'),null);
  assert.equal(p.takeRatesProposal(id).rates[0].annualRateBps,2490);assert.equal(p.takeRatesProposal(id),null);
  assert.equal(p.offerRatesProposal({accountId:id,rates:[{kind:'purchase',annualRateBps:-1}],source:''}),false);
});
test('gate lookup error never calls the model',async()=>{
  calls=[];const r=await st.readStatementWithAi(owner,{bytes:pdf(),password:'',text:'t'},{...deps(good),decision:async()=>{throw new Error('db');}});
  assert.deepEqual(r,{status:'failed'});assert.equal(calls.length,0);
});
test('protected text with thousands of short lines is trimmed to fit the serialised cap',async()=>{
  calls=[];const text=Array(30000).fill('ab 1.00').join('\n');
  const r=await st.readStatementWithAi(owner,{bytes:pdf(),password:'x',text},deps(good));
  assert.equal(r.status,'ok');assert.ok(Buffer.byteLength(calls[0].prompt,'utf8')<=st.AI_STATEMENT_TEXT_CAP+2048);
});
test('escaped or prefix encryption markers count as protected',async()=>{
  for(const m of ['/Encrypt','/Encr','/Enc#72ypt']){calls=[];const r=await st.readStatementWithAi(owner,{bytes:pdf(m+' 1 0 R'),password:'',text:'t'},deps(good));assert.equal(r.mode,'text',m);assert.equal(calls[0].file,undefined);}
});
test('AI gets only the remaining request budget and is skipped below 8 s',async()=>{
  let seen;const d=(out)=>({decision:async()=>'ok',generate:async(o,f,s,p,schema,opt)=>{seen=opt.timeoutMs;return out;}});
  calls=[];
  const low=await st.readStatementWithAi(owner,{bytes:pdf(),password:'',text:'t',remainingMs:7999},d(good));
  assert.deepEqual(low,{status:'skipped',reason:'Skipped: time limit reached reading the PDF.'});assert.equal(seen,undefined);
  await st.readStatementWithAi(owner,{bytes:pdf(),password:'',text:'t',remainingMs:12000},d(good));assert.equal(seen,12000);
  await st.readStatementWithAi(owner,{bytes:pdf(),password:'',text:'t',remainingMs:60000},d(good));assert.equal(seen,25000);
  assert.equal(st.STATEMENT_REQUEST_BUDGET_MS,75000);
});
test('invalid rows are dropped, long text trimmed, extra rows sliced, bad closing fields become null',async()=>{
  const tx=good.transactions[0];
  const out={...good,closing:{...good.closing,balance:'12.345'},
   transactions:[tx,{date:'2026-02-31',description:'x',amount:'1'},{...tx,amount:'1.234'},{...tx,description:'D'.repeat(200)},...Array(250).fill(tx)],
   rates:[{...good.rates[0],aprPercent:5000},good.rates[1]]};
  const r=await st.readStatementWithAi(owner,{bytes:pdf(),password:'',text:''},deps(out));
  assert.equal(r.status,'ok');
  assert.equal(r.suggestions.closing.balance,null);assert.equal(r.suggestions.closing.date,'2026-11-06');
  assert.equal(r.suggestions.transactions.length,200);assert.equal(r.suggestions.transactions[1].description.length,80);
  assert.deepEqual(r.suggestions.rates.map(x=>x.kind),['cash']);
});
test('toRates fallback never returns duplicate kinds',async()=>{
  const dup={kind:'purchase',aprPercent:20,promoAprPercent:null,promoEndsOn:null,feePercent:null,minimumFeePounds:null,label:null};
  const r=await st.readStatementWithAi(owner,{bytes:pdf(),password:'',text:''},deps({...good,rates:[dup,dup]}));
  assert.equal(r.status,'ok');assert.equal(r.suggestions.rates.filter(x=>x.kind==='purchase').length,1);
});
