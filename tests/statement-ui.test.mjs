import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
// The legacy jsdom-style test drove ui/statements-bridge.js, which is now a stub. These model tests cover the same behaviours
// against the React screen's pure model (lib/statements/review.ts) and browser client (lib/client/statements.ts).
const R=loadTs('lib/statements/review.ts');
const C=loadTs('lib/client/statements.ts');
const header='Date,Description,Amount,Notes\n';
const valid=header+'2026-11-20,Groceries,-12.34,fixture\n';

const store=new Map();
globalThis.sessionStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
globalThis.location={replace(){}};
const json=(status,body)=>({status,ok:status>=200&&status<300,json:async()=>body});
function stubFetch(handler){const calls=[];globalThis.fetch=async(path,init={})=>{calls.push({path,init});return handler(path,init,calls);};return calls;}
const session=(path)=>path==='/api/auth/session'?json(200,{user:{id:'u1'}}):null;
const pdf=(size=100)=>Object.assign(new File([new Uint8Array(4)],'synthetic.pdf',{type:'application/pdf'}),{});

test('CSV handles escaped quotes, embedded comma/newline, CRLF and DD/MM/YYYY dates',()=>{
  const rows=R.parseReviewCsv('Date,Description,Amount,Notes\r\n20/11/2026,"A, ""quoted"" merchant",-1.23,"line one\nline two"\r\n');
  assert.deepEqual(rows,[{name:'A, "quoted" merchant',date:'2026-11-20',amount:'-1.23',notes:'line one\nline two'}]);
  const out=R.buildImportRows(rows,new Set([0]),new Set(),'account-a','uncategorised');
  assert.equal(out[0].affectsBalance,false);assert.equal(out[0].account,'account-a');assert.equal(out[0].excludeFromReports,false);
});
test('malformed CSV and more than 200 rows are rejected; exactly 200 is accepted',()=>{
  const cases=[['open quote',header+'2026-11-20,"unclosed,-1.00,',/quotation/],['wrong headers','Name,Date,Amount\nfixture,2026-11-20,-1\n',/Use columns/],['invalid calendar date',header+'2026-02-30,Invalid,-1,\n',/Check date/],['too many columns',header+'2026-11-20,Fixture,-1,note,extra\n',/Check CSV row/],['invalid money',header+'2026-11-20,Fixture,-1.234,note\n',/signed decimal/],['201 rows',header+Array.from({length:201},()=>'2026-11-20,Fixture,-1,note').join('\n'),/200 rows/],['no rows',header,/at least one/]];
  for(const [name,csv,msg] of cases)assert.throws(()=>R.parseReviewCsv(csv),msg,name);
  assert.equal(R.parseReviewCsv(header+Array.from({length:200},()=>'2026-11-20,Fixture,-1,note').join('\n')).length,200);
});
test('import rows keep only ticked rows, flag internal movements and never affect balances',()=>{
  const rows=R.parseReviewCsv(valid+'2026-11-21,Transfer,-5.00,\n2026-11-22,Wages,100.00,\n');
  const out=R.buildImportRows(rows,new Set([2,0]),new Set([2]),'a','tag-2');
  assert.deepEqual(out.map(r=>[r.name,r.excludeFromReports,r.affectsBalance,r.tagId]),[['Groceries',false,false,'tag-2'],['Wages',true,false,'tag-2']]);
  const cmd=R.buildImportCommand(out,'x'.repeat(100),7);
  assert.equal(cmd.action,'transaction.import');assert.equal(cmd.version,7);assert.equal(cmd.source.length,64);
});
test('save gates: confirm tick first, then OCR confirmation',()=>{
  assert.match(R.saveGate(false,true,true),/confirm the details/);
  assert.match(R.saveGate(true,false,true),/OCR/);
  assert.equal(R.saveGate(true,false,false),null);assert.equal(R.saveGate(true,true,true),null);
});
test('OCR suggestions are never prefilled; text matches only when high confidence',()=>{
  const ocr={text:'t',extraction:{method:'ocr',pages:1,ocrPages:[1],warnings:[]},candidates:{amount:{value:'123.45',confidence:'review',provenance:[{page:1}]}}};
  assert.equal(R.needsOcrReview(ocr),true);
  assert.deepEqual(R.balanceDefaults(ocr,'2026-12-01'),{asOf:'',balance:'',limit:'',payment:'',due:''});
  const text={text:'t',candidates:{amount:{value:'9.99',confidence:'high'},observed_on:{value:'2026-11-30',confidence:'high'},credit_limit:{value:'500',confidence:'review'}}};
  assert.deepEqual(R.balanceDefaults(text,'2026-12-01'),{asOf:'2026-11-30',balance:'9.99',limit:'',payment:'',due:''});
  assert.equal(R.balanceDefaults(null,'2026-12-01').asOf,'2026-12-01');
});
test('statement body carries versions, trims optional fields and caps the source',()=>{
  const b=R.buildStatementBody({account:'a',asOf:'2026-11-30',balance:'12.30',limit:'',payment:'',due:'',applyCurrent:true},{statements:3,account:2,ledger:9},'s'.repeat(200));
  assert.deepEqual(b,{version:3,account:'a',accountVersion:2,ledgerVersion:9,asOf:'2026-11-30',balance:'12.30',limit:'',payment:'',due:'',source:'s'.repeat(120),applyCurrent:true});
});
test('AI figures only prefill; AI rows append below typed CSV and never overwrite it',()=>{
  const s={closing:{date:'2026-11-30',balance:'50.00',limit:null,minimumPayment:'5.00',dueDate:null},transactions:[{date:'2026-11-01',description:'A, "B"',amount:'-1.00'}],rates:[],purchaseApr:'29.90'};
  assert.deepEqual(R.balancePrefillFromAi(s),{date:'2026-11-30',balance:'50.00',limit:'',payment:'5.00',due:''});
  assert.equal(R.appendAiRows(header,s.transactions).appended,false);
  assert.equal(R.appendAiRows(header,s.transactions).csv,header+'2026-11-01,"A, ""B""",-1.00,\n');
  const typed=R.appendAiRows(valid.trimEnd(),s.transactions);
  assert.equal(typed.appended,true);assert.ok(typed.csv.startsWith(valid));assert.ok(typed.csv.endsWith('"A, ""B""",-1.00,\n'));
  assert.equal(R.parseReviewCsv(typed.csv).length,2);
  assert.deepEqual(R.aprOffer({text:'',ai:{status:'ok',mode:'pdf',suggestions:s}}),{value:'29.90',source:R.AI_LABEL,date:'2026-11-30'});
  assert.equal(R.aprOffer({text:'',candidates:{current_apr:{value:'19.9',confidence:'high',provenance:[{page:2}]}}}).source,'User-reviewed imported statement');
  assert.equal(R.aiSuggestions({text:'',ai:{status:'off'}}),null);
});
test('password travels only in the multipart body; OCR option too; no JSON content type',async()=>{
  const calls=stubFetch((p)=>session(p)??json(200,{text:'Synthetic',candidates:{}}));
  const res=await C.extractStatement('u1',pdf(),'Synthetic unlock secret',true);
  assert.equal(res.ok,true);
  const upload=calls.find(c=>c.path==='/api/statements/extract');
  assert.equal(upload.init.method,'POST');assert.equal(upload.init.body.get('password'),'Synthetic unlock secret');assert.equal(upload.init.body.get('forceOcr'),'true');assert.equal(upload.init.body.get('file').name,'synthetic.pdf');
  assert.equal(upload.init.headers['Content-Type'],undefined);assert.equal(upload.init.headers['X-Veloquid-Owner'],'u1');
  for(const c of calls)assert.ok(!String(c.path).includes('Synthetic unlock secret'));
  assert.equal([...store.values()].some(v=>String(v).includes('Synthetic unlock')),false);
});
test('oversized files are refused before any request; server errors surface; timeout signal is used',async()=>{
  const calls=stubFetch(()=>json(500,{}));
  const big=Object.defineProperty(pdf(),'size',{value:5*1024*1024+1});
  assert.match((await C.extractStatement('u1',big,'',false)).message,/5 MiB/);assert.equal(calls.length,0);
  stubFetch((p)=>session(p)??json(400,{error:'Synthetic extraction failure'}));
  assert.match((await C.extractStatement('u1',pdf(),'',false)).message,/Synthetic extraction failure/);
  const ctrl=new AbortController();
  const seen=stubFetch((p,init)=>session(p)??new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true})));
  const pending=C.extractStatement('u1',pdf(),'',false,ctrl.signal);
  await new Promise(r=>setImmediate(r));ctrl.abort(new DOMException('t','TimeoutError'));
  assert.match((await pending).message,/too long/);assert.ok(seen.some(c=>c.init.signal===ctrl.signal));
  assert.equal(R.EXTRACT_TIMEOUT_MS,80000);assert.equal(R.MAX_FILE_BYTES,5*1024*1024);
});
test('saves reuse one idempotency key for the same details, refuse changed details, and clear on rejection',async()=>{
  store.clear();const keys=[];let mode='net';
  stubFetch((p,init)=>{const s=session(p);if(s)return s;if(p.startsWith('/api/accounts?command='))return json(200,{});keys.push(init.headers['Idempotency-Key']);if(mode==='net')throw new Error('offline');return json(mode==='bad'?400:200,{error:'Nope'});});
  const attempt={current:null};
  assert.equal((await C.postStatementCommand('u1','statement-review','/api/statements',{a:1},attempt)).ok,false);
  assert.match(store.get('veloquid-pending-statement-review:u1'),/^[0-9a-f-]{36}$/);
  assert.match((await C.postStatementCommand('u1','statement-review','/api/statements',{a:2},attempt)).message,/original change/);
  await C.postStatementCommand('u1','statement-review','/api/statements',{a:1},attempt);
  assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
  mode='bad';assert.equal((await C.postStatementCommand('u1','statement-review','/api/statements',{a:1},attempt)).ok,false);
  assert.equal(attempt.current,null);assert.equal(store.size,0);
  mode='ok';attempt.current=null;assert.equal((await C.postStatementCommand('u1','statement-import','/api/ledger',{a:1},attempt)).ok,true);assert.equal(store.size,0);
});
test('an uncertain earlier save that committed is reported instead of being repeated',async()=>{
  store.clear();store.set('veloquid-pending-statement-review:u1','11111111-1111-4111-8111-111111111111');
  const calls=stubFetch((p)=>session(p)??json(200,{receipt:{ok:true}}));
  const res=await C.postStatementCommand('u1','statement-review','/api/statements',{a:1},{current:null});
  assert.equal(res.ok,false);assert.equal(res.kind,'completed');assert.equal(calls.some(c=>c.init.method==='POST'),false);assert.equal(store.size,0);
});
test('409 duplicate rejection keeps the server message and clears the attempt',async()=>{
  store.clear();
  stubFetch((p,init)=>session(p)??(p.startsWith('/api/accounts?command=')?json(200,{}):json(409,{error:'The reviewed import includes matching transactions. Remove duplicates before importing.'})));
  const attempt={current:null};const res=await C.postStatementCommand('u1','statement-import','/api/ledger',{a:1},attempt);
  assert.equal(res.kind,'conflict');assert.match(res.message,/matching transactions/);assert.equal(attempt.current,null);
});
const P=loadTs('lib/ai/rates-proposal.ts');
test('a pending file read blocks preview, import and save',()=>{
  assert.match(R.busyBlock(true),/Wait for the selected file/);assert.equal(R.busyBlock(false),null);
});
test('read guard: a newer file or leaving the screen stops an older read from publishing',()=>{
  const g=R.createReadGuard();const a=g.begin();assert.equal(g.isCurrent(a),true);
  const b=g.begin();assert.equal(g.isCurrent(a),false);assert.equal(g.isCurrent(b),true);
  g.invalidate();assert.equal(g.isCurrent(b),false);
});
test('file reads: failures and timeouts give a message and no state, so busy can clear and retry works',async()=>{
  const csvFile=t=>({name:'a.csv',size:t.length,text:async()=>t});
  const ok=await R.readStatementFile(csvFile(valid),async()=>assert.fail());
  assert.equal(ok.ok,true);assert.equal(ok.review.length,1);assert.equal(ok.extracted,null);
  assert.match((await R.readStatementFile({name:'a.pdf',size:5*1024*1024+1,text:async()=>''},async()=>assert.fail())).message,/5 MiB/);
  assert.match((await R.readStatementFile(csvFile('bad'),async()=>assert.fail())).message,/at least one|Use columns/);
  assert.match((await R.readStatementFile({name:'a.pdf',size:1,text:async()=>''},async()=>({ok:false,message:'Synthetic timeout'}))).message,/Synthetic timeout/);
  assert.match((await R.readStatementFile({name:'a.pdf',size:1,text:async()=>''},async()=>{throw new Error('boom');})).message,/boom/);
  const pdfRead=await R.readStatementFile({name:'a.pdf',size:1,text:async()=>''},async()=>({ok:true,data:{text:'t'}}));
  assert.equal(pdfRead.ok,true);assert.equal(pdfRead.extracted.text,'t');assert.deepEqual(pdfRead.review,[]);
});
test('editing the CSV discards a preview and says so; no message without a preview',()=>{
  assert.deepEqual(R.afterCsvEdit(true),{review:[],message:'CSV changed. Preview the edited rows again before importing.'});
  assert.equal(R.afterCsvEdit(false).message,null);
});
test('a rates proposal offered by Statements survives until the account takes it',()=>{
  const id='11111111-1111-4111-8111-111111111111';
  assert.equal(P.offerRatesProposal({accountId:id,rates:[{kind:'purchase',annualRateBps:2990}],source:'AI reading of imported statement'}),true);
  // leaving the Statements screen runs only the read guard's invalidate, which never touches the proposal
  R.createReadGuard().invalidate();
  assert.equal(P.takeRatesProposal(id).rates[0].annualRateBps,2990);assert.equal(P.takeRatesProposal(id),null);
});
