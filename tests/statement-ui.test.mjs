import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../ui/statements-bridge.js',import.meta.url),'utf8');
const header='Date,Description,Amount,Notes\n';
const valid=header+'2026-11-20,Groceries,-12.34,fixture\n';
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const settle=async()=>{await new Promise(resolve=>setImmediate(resolve));};
function browser(){
 const events={},messages=[],commands=[],requests=[],timeouts=[];let html='';
 const message={textContent:''},passwordInput={value:''},ocrInput={checked:false};
 class TextArea {constructor(value){this.value=value;this.name='csv';}closest(){return {id:'statement-csv-form'};}}
 const document={querySelector:()=>({}),getElementById:id=>id==='statement-message'?message:id==='statement-import-form'&&html.includes('id="statement-import-form"')?{remove(){html=html.replace(/<form id="statement-import-form">[\s\S]*?<\/form>/,'');}}:null};
 const window={addEventListener(type,fn){(events[type]??=[]).push(fn);},veloquidWorkspace:{owner:'synthetic-owner-a',checkSession:async()=>{},request:async(path,options)=>{requests.push({path,options});return {text:'Synthetic extracted statement',candidates:{}};}},veloquidLedgerCommand:async body=>{commands.push(body);return true;},veloquidConnectedCommand:async(...args)=>{commands.push(args);return true;},veloquidLedgerVersion:()=>0};
 const context=vm.createContext({window,document,featurePages:{},HTMLTextAreaElement:TextArea,FormData:class {constructor(form){this.data=form?.data??{};}append(k,v){this.data[k]=v;}get(k){return [].concat(this.data[k]??[])[0]??null;}getAll(k){return [].concat(this.data[k]??[]);}has(k){return k in this.data;}},AbortSignal:{timeout(ms){const controller=new AbortController();timeouts.push({ms,controller});return controller.signal;}},accounts:[{id:'account-a',version:1}],tagItems:[],accountOptions:()=>'<option value="account-a">Fixture</option>',esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),toast:value=>messages.push(value),$:selector=>selector==='#statement-password'?passwordInput:selector==='#statement-force-ocr'?ocrInput:message,page:'statementplaceholder',render:()=>{html=context.featurePages.statementplaceholder();}});
 vm.runInContext(source,context,{filename:'ui/statements-bridge.js'});
 function dispatch(type,target){const event={target,preventDefault(){},stopImmediatePropagation(){}};for(const listener of events[type]??[])listener(event);}
 const api={setOptions(password='',forceOcr=false){passwordInput.value=password;ocrInput.checked=forceOcr;},get password(){return passwordInput.value;},window,messages,commands,requests,timeouts,TextArea,get html(){return context.featurePages.statementplaceholder();},get rendered(){return html;},get message(){return message.textContent;},select(file){dispatch('change',{id:'statement-file',files:[file]});},submit(id,data={}){dispatch('submit',{id,data});},edit(value){dispatch('input',new TextArea(value));}};
 return api;
}
const csvFile=(text=valid)=>({name:'synthetic.csv',size:Buffer.byteLength(text),text:async()=>text});
const pdfFile=()=>({name:'synthetic.pdf',size:100});
async function withPreview(){const b=browser();b.select(csvFile());await settle();assert.match(b.html,/id="statement-import-form"/);return b;}
function noPreview(b){assert.doesNotMatch(b.html,/id="statement-import-form"/);assert.doesNotMatch(b.html,/Extracted PDF text/);}
test('selecting oversized or failed PDF clears the previous CSV preview and permits recovery',async()=>{
 for(const kind of ['oversized','failed']){const b=await withPreview();if(kind==='failed')b.window.veloquidWorkspace.request=async()=>{throw new Error('Synthetic extraction failure');};
  b.select({...pdfFile(),...(kind==='oversized'?{size:5*1024*1024+1}:{})});noPreview(b);await settle();noPreview(b);assert.match(b.message,kind==='oversized'?/5 MiB/:/Synthetic extraction failure/);assert.doesNotMatch(b.html,/accept="application\/pdf,text\/csv,.csv,.pdf" disabled/);
  b.select(csvFile());await settle();assert.match(b.html,/id="statement-import-form"/);assert.equal(b.commands.length,0);
 }
});
test('PDF timeout clears busy state and permits retry using the supplied timeout signal',async()=>{
 const b=await withPreview();b.window.veloquidWorkspace.request=async(path,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
 b.select(pdfFile());await settle();assert.equal(b.timeouts.length,1);assert.equal(b.timeouts[0].ms,80000);assert.match(b.html,/accept="application\/pdf,text\/csv,.csv,.pdf" disabled/);
 b.timeouts[0].controller.abort(new Error('Synthetic timeout'));await settle();noPreview(b);assert.match(b.message,/Synthetic timeout/);assert.doesNotMatch(b.html,/accept="application\/pdf,text\/csv,.csv,.pdf" disabled/);
 b.select(csvFile());await settle();assert.match(b.html,/id="statement-import-form"/);
});
test('editing CSV invalidates preview until explicitly previewed again',async()=>{
 const b=await withPreview();b.edit(valid.replace('Groceries','Edited description'));noPreview(b);assert.doesNotMatch(b.rendered,/id="statement-import-form"/);assert.match(b.message,/Preview the edited rows again/);
 b.submit('statement-csv-form',{csv:valid.replace('Groceries','Edited description')});assert.match(b.html,/Edited description/);assert.match(b.html,/id="statement-import-form"/);assert.equal(b.commands.length,0);
});
test('pending file read blocks preview, history import and balance save',async()=>{
 const b=await withPreview(),pending=deferred();b.select({name:'pending.csv',size:100,text:()=>pending.promise});noPreview(b);
 for(const id of ['statement-csv-form','statement-import-form','statement-balance-form']){b.submit(id,{csv:valid,confirmed:'on',row:['0'],account:'account-a',balance:'90',asOf:'2026-11-20'});assert.match(b.message,/Wait for the selected file/);assert.equal(b.commands.length,0);noPreview(b);}
 pending.resolve(valid);await settle();assert.match(b.html,/id="statement-import-form"/);
});
test('owner change during CSV read cannot publish the previous owner preview',async()=>{
 const b=browser(),pending=deferred();b.select({name:'old-owner.csv',size:100,text:()=>pending.promise});b.window.veloquidWorkspace.owner='synthetic-owner-b';pending.resolve(valid.replace('Groceries','OLD OWNER PRIVATE ROW'));await settle();noPreview(b);assert.doesNotMatch(b.html,/OLD OWNER PRIVATE ROW/);assert.equal(b.commands.length,0);
 b.select(csvFile());await settle();assert.match(b.html,/id="statement-import-form"/);
});
test('owner change during session check or extraction cannot publish previous PDF data',async()=>{
 for(const phase of ['session','extraction']){const b=browser(),pending=deferred();if(phase==='session')b.window.veloquidWorkspace.checkSession=()=>pending.promise;else b.window.veloquidWorkspace.request=()=>pending.promise;
  b.select(pdfFile());await settle();b.window.veloquidWorkspace.owner='synthetic-owner-b';pending.resolve({text:'OLD OWNER PRIVATE PDF',candidates:{}});await settle();noPreview(b);assert.doesNotMatch(b.html,/OLD OWNER PRIVATE PDF/);assert.equal(b.commands.length,0);if(phase==='session')assert.equal(b.requests.length,0);
  b.select(csvFile());await settle();assert.match(b.html,/id="statement-import-form"/);
 }
});
test('CSV handles escaped quotes, embedded comma/newline and CRLF without splitting records',async()=>{
 const b=browser();b.submit('statement-csv-form',{csv:'Date,Description,Amount,Notes\r\n20/11/2026,"A, ""quoted"" merchant",-1.23,"line one\nline two"\r\n'});assert.match(b.html,/id="statement-import-form"/);
 b.submit('statement-import-form',{confirmed:'on',row:['0'],account:'account-a',tagId:'uncategorised'});assert.equal(b.commands.length,1);const row=b.commands[0].transactions[0];assert.equal(row.name,'A, "quoted" merchant');assert.equal(row.notes,'line one\nline two');assert.equal(row.date,'2026-11-20');assert.equal(row.amount,'-1.23');assert.equal(row.affectsBalance,false);await settle();
});
test('malformed CSV and more than 200 rows reject and invalidate earlier previews',async()=>{
 const cases=[['open quote',header+'2026-11-20,"unclosed,-1.00,',/quotation/],['wrong headers','Name,Date,Amount\nfixture,2026-11-20,-1\n',/Use columns/],['invalid calendar date',header+'2026-02-30,Invalid,-1,\n',/Check date/],['too many columns',header+'2026-11-20,Fixture,-1,note,extra\n',/Check CSV row/],['invalid money',header+'2026-11-20,Fixture,-1.234,note\n',/signed decimal/],['201 rows',header+Array.from({length:201},()=> '2026-11-20,Fixture,-1,note').join('\n'),/200 rows/]];
 for(const [name,csv,message] of cases){const b=await withPreview();b.submit('statement-csv-form',{csv});noPreview(b);assert.match(b.message,message,name);assert.equal(b.commands.length,0);}
 const b=browser();b.submit('statement-csv-form',{csv:header+Array.from({length:200},()=> '2026-11-20,Fixture,-1,note').join('\n')});assert.equal((b.html.match(/name="row"/g)||[]).length,200);
});

test('password input is masked and transient, OCR option travels in multipart body',async()=>{
 const b=browser();assert.match(b.html,/id="statement-password"[^>]*type="password"/);assert.match(b.html,/id="statement-force-ocr"/);
 b.setOptions('Synthetic unlock secret',true);b.select(pdfFile());assert.equal(b.password,'');await settle();
 assert.equal(b.requests.length,1);const request=b.requests[0].options;assert.equal(request.headers?.['Content-Type'],undefined);assert.equal(request.body.get('password'),'Synthetic unlock secret');assert.equal(request.body.get('forceOcr'),'true');assert.equal(request.body.get('file').name,'synthetic.pdf');assert.doesNotMatch(b.html,/Synthetic unlock secret/);assert.equal(b.commands.length,0);
});
test('OCR suggestions remain unfilled and require explicit figure verification before saving',async()=>{
 const b=browser();b.window.veloquidWorkspace.request=async()=>({text:'Closing balance 123.45',extraction:{method:'ocr',pages:1,ocrPages:[1],warnings:['Check every figure']},candidates:{amount:{value:'123.45',confidence:'review',provenance:[{page:1,label:'Closing balance'}]}}});
 b.select(pdfFile());await settle();assert.match(b.html,/123.45/);assert.match(b.html,/Needs review/);assert.match(b.html,/name="ocrConfirmed"/);assert.match(b.html,/name="balance"[^>]*value=""/);assert.doesNotMatch(b.html,/name="balance"[^>]*value="123.45"/);
 b.submit('statement-balance-form',{account:'account-a',confirmed:'on',balance:'123.45',asOf:'2026-11-30'});assert.equal(b.commands.length,0);assert.match(b.message,/OCR/);
 b.submit('statement-balance-form',{account:'account-a',confirmed:'on',ocrConfirmed:'on',balance:'123.45',asOf:'2026-11-30'});await settle();assert.equal(b.commands.length,1);assert.equal(b.commands[0][2].balance,'123.45');
});
