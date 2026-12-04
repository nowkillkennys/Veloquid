import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {hash,Algorithm} from '@node-rs/argon2';
const base=process.env.VERIFY_BASE_URL,origin=process.env.VERIFY_ORIGIN;
if(!base||origin!=='http://127.0.0.1:13033'||!process.env.VERIFY_ADMIN_URL)throw new Error('Disposable verification environment required');
const admin=new pg.Pool({connectionString:process.env.VERIFY_ADMIN_URL,max:2});
const password='Synthetic-Verification-Only-2026!';let passwordHash;
before(async()=>{passwordHash=await hash(password,{algorithm:Algorithm.Argon2id,memoryCost:19456,timeCost:2,parallelism:1});});
after(()=>admin.end());
async function client() {
 const id=randomUUID(),username='verify.'+id.replaceAll('-','');
 await admin.query('INSERT INTO app_users(id,username,password_hash) VALUES($1,$2,$3)',[id,username,passwordHash]);
 let cookie='';
 async function request(path,{method='GET',body,owner=id,key,headers={}}={}) {
  const response=await fetch(base+path,{method,redirect:'manual',headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(owner?{'X-Veloquid-Owner':owner}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(key?{'Idempotency-Key':key}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
  const set=response.headers.get('set-cookie');if(set)cookie=set.split(';')[0];
  const text=await response.text();let data;try{data=JSON.parse(text);}catch{data=text;}
  return {status:response.status,data,headers:response.headers};
 }
 const login=await request('/api/auth/login',{method:'POST',owner:null,body:{username,password}});assert.equal(login.status,200);
 return {id,username,password,request,get cookie(){return cookie;}};
}
async function get(c,path){const r=await c.request(path);assert.equal(r.status,200,`${path}: ${JSON.stringify(r.data)}`);return r.data;}
async function post(c,path,body,{key=randomUUID(),status=200,...options}={}){const r=await c.request(path,{method:'POST',body,key,...options});assert.equal(r.status,status,`${path}: ${JSON.stringify(r.data)}`);return r.data;}
const account=(name,kind='current',balance='1000')=>({name,kind,balance,provider:'Fixture Bank',included:true});
async function createAccounts(c,details){const r=await post(c,'/api/account-commands',{action:'accounts.create',accounts:details});return r.ids;}
async function ledger(c,input,opts){const l=await get(c,'/api/ledger');return post(c,'/api/ledger',{...input,version:l.version},opts);}
const tx=(id,amount='-10',date='2026-11-20')=>({name:'Fixture groceries',date,amount,account:id,tagId:'tag-2',notes:'',affectsBalance:true});
async function balance(c,id){return (await get(c,'/api/accounts')).accounts.find(a=>a.id===id).signedMinor;}
async function updateAccount(c,id,patch){const a=(await get(c,'/api/accounts')).accounts.find(a=>a.id===id);return post(c,'/api/account-commands',{action:'account.update',id,version:a.version,account:{...account(a.name,a.kind,(Number(a.signedMinor)/100*(a.kind==='credit_card'?-1:1)).toFixed(2)),...patch}});}

test('auth cookies, same-origin writes and owner headers are enforced',async()=>{
 const c=await client();const a=await c.request('/api/accounts',{owner:randomUUID()});assert.equal(a.status,409);
 const csrf=await c.request('/api/account-commands',{method:'POST',body:{},headers:{Origin:'https://untrusted.invalid'}});assert.equal(csrf.status,403);
 assert.match(c.cookie,/^veloquid_local_session=/);
 const login=await c.request('/api/auth/login',{method:'POST',owner:null,body:{username:c.username,password}});
 assert.match(login.headers.get('set-cookie'),/HttpOnly/i);assert.match(login.headers.get('set-cookie'),/SameSite=strict/i);
 assert.match(login.headers.get('cache-control'),/no-store/);
});
test('accounts preserve liability signs, credit balances, atomic idempotency and stale versions',async()=>{
 const c=await client(),key=randomUUID(),body={action:'accounts.create',accounts:[account('Current'),account('Card','credit_card','500'),account('Card credit','credit_card','-10')]};
 const first=await post(c,'/api/account-commands',body,{key});const second=await post(c,'/api/account-commands',body,{key});assert.deepEqual(second,first);
 assert.equal((await get(c,'/api/accounts')).accounts.length,3);assert.equal(await balance(c,first.ids[1]),'-50000');assert.equal(await balance(c,first.ids[2]),'1000');
 await post(c,'/api/account-commands',{...body,accounts:[account('Changed')]},{key,status:409});
 await post(c,'/api/account-commands',{action:'account.update',id:first.ids[0],version:999,account:account('No overwrite')},{status:409});
});
test('ledger exact-penny create, update, account move and remove reverse only posted effects',async()=>{
 const c=await client(),[one,two]=await createAccounts(c,[account('One'),account('Two','current','0')]);
 await ledger(c,{action:'transaction.create',transaction:tx(one,'-0.29')});assert.equal(await balance(c,one),'99971');
 let l=await get(c,'/api/ledger'),id=l.transactions[0].id;
 await ledger(c,{action:'transaction.update',id,transaction:tx(two,'-0.31')});assert.equal(await balance(c,one),'100000');assert.equal(await balance(c,two),'-31');
 await ledger(c,{action:'transaction.remove',id});assert.equal(await balance(c,two),'0');
 await ledger(c,{action:'transaction.create',transaction:{...tx(one,'-99'),affectsBalance:false}});assert.equal(await balance(c,one),'100000');
});
test('manual balance anchors prevent editing/deleting included history from posting twice',async()=>{
 const c=await client(),[id]=await createAccounts(c,[account('Anchored','current','100')]);
 await ledger(c,{action:'transaction.create',transaction:tx(id,'-10')});await updateAccount(c,id,{balance:'80'});
 const old=(await get(c,'/api/ledger')).transactions[0].id;
 await ledger(c,{action:'transaction.update',id:old,transaction:tx(id,'-20')});assert.equal(await balance(c,id),'8000');
 await ledger(c,{action:'transaction.create',transaction:tx(id,'-5')});assert.equal(await balance(c,id),'7500');
 await ledger(c,{action:'transaction.remove',id:old});assert.equal(await balance(c,id),'7500');
});
test('metadata-only account updates preserve anchors',async()=>{
 const c=await client(),[id]=await createAccounts(c,[account('Anchored','current','100')]);
 await ledger(c,{action:'transaction.create',transaction:tx(id,'-10')});await updateAccount(c,id,{balance:'80'});await updateAccount(c,id,{name:'Renamed'});
 const old=(await get(c,'/api/ledger')).transactions[0].id;
 await ledger(c,{action:'transaction.remove',id:old});assert.equal(await balance(c,id),'8000');
});
test('paired internal transfers change both balances and delete together',async()=>{
 const c=await client(),[one,two]=await createAccounts(c,[account('Current'),account('Card','credit_card','100')]);
 await ledger(c,{action:'transfer.create',from:one,to:two,amount:'25.50',name:'Card payment',date:'2026-11-20'});
 const l=await get(c,'/api/ledger');assert.equal(l.transactions.length,2);assert.equal(l.transactions[0].transferId,l.transactions[1].transferId);
 assert.equal(await balance(c,one),'97450');assert.equal(await balance(c,two),'-7450');
 await ledger(c,{action:'transaction.remove',id:l.transactions[0].id});assert.equal((await get(c,'/api/ledger')).transactions.length,0);assert.equal(await balance(c,two),'-10000');
 await ledger(c,{action:'transfer.create',from:one,to:one,amount:'1',name:'Invalid',date:'2026-11-20'},{status:400});
});
test('concurrent ledger saves accept one version and reject the stale competitor',async()=>{
 const c=await client(),[id]=await createAccounts(c,[account('Race')]),l=await get(c,'/api/ledger');
 const results=await Promise.all([1,2].map(n=>c.request('/api/ledger',{method:'POST',key:randomUUID(),body:{action:'transaction.create',version:l.version,transaction:tx(id,String(-n))}})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal((await get(c,'/api/ledger')).transactions.length,1);
});
test('reviewed imports preserve balance and reject duplicate rows atomically',async()=>{
 const c=await client(),[id]=await createAccounts(c,[account('Import')]),row={...tx(id,'-12'),affectsBalance:false};
 await ledger(c,{action:'transaction.import',transactions:[row],source:'synthetic.csv'});
 await ledger(c,{action:'transaction.import',transactions:[row],source:'synthetic.csv'},{status:409});
 assert.equal((await get(c,'/api/ledger')).transactions.length,1);assert.equal(await balance(c,id),'100000');
});
async function statement(c,id,patch={}) {
 const s=await get(c,'/api/statements'),a=(await get(c,'/api/accounts')).accounts.find(a=>a.id===id),l=await get(c,'/api/ledger');
 return {version:s.version,account:id,accountVersion:a.version,ledgerVersion:l.version,asOf:'2026-11-19',balance:'90',limit:'',payment:'',due:'',source:'synthetic.pdf',applyCurrent:false,...patch};
}
test('statement upgrade preserves reviewed metadata and rebases with later posted entries',async()=>{
 const c=await client(),[id]=await createAccounts(c,[account('Statement','current','100')]);
 await ledger(c,{action:'transaction.create',transaction:tx(id,'-10','2026-11-20')});
 await post(c,'/api/statements',await statement(c,id,{limit:'200',payment:'5',due:'2026-12-05'}));
 await post(c,'/api/statements',await statement(c,id,{applyCurrent:true}));
 assert.equal(await balance(c,id),'8000');const s=await get(c,'/api/statements');assert.equal(s.statements.length,1);
 assert.equal(s.statements[0].limitMinor,'20000');assert.equal(s.statements[0].paymentMinor,'500');assert.equal(s.statements[0].due,'2026-12-05');
 const savedAccount=(await get(c,'/api/accounts')).accounts[0];assert.equal(savedAccount.limitMinor,null);assert.equal(savedAccount.statementAsOf,'2026-11-19');
 await post(c,'/api/statements',await statement(c,id,{asOf:'2026-11-18',applyCurrent:true}),{status:409});
});
test('statement application rejects changed account kind without mutation',async()=>{
 const c=await client(),[id]=await createAccounts(c,[account('Changed kind','credit_card','90')]);
 await post(c,'/api/statements',await statement(c,id));await updateAccount(c,id,{kind:'current',balance:'-90'});
 const old=await balance(c,id);await post(c,'/api/statements',await statement(c,id,{applyCurrent:true}),{status:409});assert.equal(await balance(c,id),old);
 assert.equal((await get(c,'/api/statements')).statements[0].applied,false);
});
test('tag deletion detaches transactions, budgets and preferences without deleting financial history',async()=>{
 const c=await client(),[id]=await createAccounts(c,[account('Tags')]),tag=randomUUID();
 await post(c,'/api/tags',{version:0,detailed:true,tags:[{id:tag,name:'Custom fixture',color:'#336699',icon:'money.svg',parent:''}]});
 await ledger(c,{action:'transaction.create',transaction:{...tx(id),tagId:tag}});
 const b=await get(c,'/api/budgets');await post(c,'/api/budgets',{version:b.version,duration:'Monthly',start:'2026-11-01',budgets:[{id:randomUUID(),name:'Fixture budget',limit:'50',color:'#336699',tagIds:[tag]}]});
 const p=await get(c,'/api/preferences');await post(c,'/api/preferences',{version:p.version,data:{...p.data,dashboardTagIds:[tag]}});
 const t=await get(c,'/api/tags');await post(c,'/api/tags',{version:t.version,detailed:true,tags:[]});
 assert.equal((await get(c,'/api/ledger')).transactions[0].tagId,'uncategorised');assert.deepEqual((await get(c,'/api/budgets')).budgets[0].tagIds,[]);
 assert.deepEqual((await get(c,'/api/preferences')).data.dashboardTagIds,[]);
});
test('planner month-end series clamp, paid marker and scoped deletion preserve balances',async()=>{
 const c=await client(),[id]=await createAccounts(c,[account('Planner')]),p=await get(c,'/api/planner');
 await post(c,'/api/planner',{action:'prediction.create',version:p.version,details:{name:'Monthly fixture',amount:'-10',date:'2028-01-31',account:id,frequency:'Monthly',interval:1,count:3,weekdays:[],end:''}});
 let q=await get(c,'/api/planner');assert.deepEqual(q.events.map(e=>e.date),['2028-01-31','2028-02-29','2028-03-31']);
 await post(c,'/api/planner',{action:'prediction.paid',version:q.version,id:q.events[0].id,paid:true});assert.equal(await balance(c,id),'100000');
 q=await get(c,'/api/planner');await post(c,'/api/planner',{action:'prediction.remove',version:q.version,id:q.events[1].id,scope:'following'});
 assert.equal((await get(c,'/api/planner')).events.length,1);
});
test('account removal keeps ledger and predictions unassigned and statement history retained',async()=>{
 const c=await client(),[id]=await createAccounts(c,[account('Remove')]);await ledger(c,{action:'transaction.create',transaction:tx(id)});
 await post(c,'/api/statements',await statement(c,id));const p=await get(c,'/api/planner');
 await post(c,'/api/planner',{action:'prediction.create',version:p.version,details:{name:'Bill',amount:'-5',date:'2026-12-10',account:id,frequency:'One-off',interval:1,count:1,weekdays:[],end:''}});
 const a=(await get(c,'/api/accounts')).accounts[0];await post(c,'/api/account-commands',{action:'account.remove',id,version:a.version});
 assert.equal((await get(c,'/api/ledger')).transactions[0].account,null);assert.equal((await get(c,'/api/planner')).events[0].account,null);assert.equal((await get(c,'/api/statements')).statements.length,1);
});
test('cross-owner account mutation and reads do not reveal or change another workspace',async()=>{
 const a=await client(),b=await client(),[id]=await createAccounts(a,[account('Private fixture')]);
 assert.equal((await get(b,'/api/accounts')).accounts.length,0);
 await post(b,'/api/account-commands',{action:'account.remove',id,version:1},{status:404});assert.equal(await balance(a,id),'100000');
});
test('bank release gates reject all activation paths and preserve disabled status',async()=>{
 const c=await client(),s=await get(c,'/api/banking/status');assert.ok(s.providers.every(p=>p.enabled===false));
 assert.equal((await c.request('/api/banking/connections')).status,503);
 await post(c,'/api/banking/commands',{action:'start',provider:'plaid',environment:'sandbox'},{status:503});
 assert.equal((await c.request('/api/banking/callback?state=fixture&code=fixture',{owner:null})).status,400);
});
function pdf() {
 const stream='BT /F1 12 Tf 50 750 Td (Synthetic fixture statement) Tj 0 -20 Td (Closing balance GBP 90.00) Tj ET';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`];
 let text='%PDF-1.4\n',offsets=[0];objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(text));text+=`${i+1} 0 obj\n${o}\nendobj\n`;});const start=Buffer.byteLength(text);
 text+=`xref\n0 6\n0000000000 65535 f \n`+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;return text;
}
test('local PDF extraction accepts synthetic text and rejects malformed input without saving history',async()=>{
 const c=await client();const extract=body=>fetch(base+'/api/statements/extract',{method:'POST',headers:{Origin:origin,Cookie:c.cookie,'X-Veloquid-Owner':c.id,'Content-Type':'application/pdf'},body});
 const good=await extract(pdf());assert.equal(good.status,200);const data=await good.json();assert.match(data.text,/Synthetic fixture statement/);
 const bad=await extract('not a PDF');assert.equal(bad.status,422);assert.equal((await get(c,'/api/statements')).statements.length,0);
});
test('password change verifies current password and revokes all existing sessions',async()=>{
 const c=await client(),firstCookie=c.cookie,second=await c.request('/api/auth/login',{method:'POST',owner:null,body:{username:c.username,password}});assert.equal(second.status,200);
 const oldCookie=c.cookie;
 await post(c,'/api/auth/password',{current:'wrong',next:'New-Synthetic-Password-2026!'},{status:400});
 await post(c,'/api/auth/password',{current:password,next:'New-Synthetic-Password-2026!'});
 for(const cookie of [firstCookie,oldCookie]){const response=await fetch(base+'/api/auth/session',{headers:{Cookie:cookie}});assert.equal(response.status,200);assert.equal((await response.json()).user,null);const protectedResponse=await fetch(base+'/api/accounts',{headers:{Cookie:cookie,'X-Veloquid-Owner':c.id}});assert.equal(protectedResponse.status,401);}
});
test('card rates and fees are stored, preserved on legacy updates, cleared and validated',async()=>{
 const c=await client(),[id]=await createAccounts(c,[account('Rate card','credit_card','500')]);
 const find=async()=>(await get(c,'/api/accounts')).accounts.find(a=>a.id===id);
 const rates=[{kind:'purchase',annualRateBps:2990,promoRateBps:0,promoEndsOn:'2027-03-01'},{kind:'cash',annualRateBps:3490,feeBps:300,feeMinMinor:'500'}];
 await updateAccount(c,id,{rates,ratesSource:'Statement Nov 2026'});
 let a=await find();assert.deepEqual(a.rates,rates);assert.equal(a.ratesSource,'Statement Nov 2026');assert.match(a.ratesConfirmedAt,/^\d{4}-\d\d-\d\dT.*Z$/);
 const confirmed=a.ratesConfirmedAt;
 await updateAccount(c,id,{name:'Renamed card'});
 a=await find();assert.equal(a.name,'Renamed card');assert.deepEqual(a.rates,rates);assert.equal(a.ratesSource,'Statement Nov 2026');assert.equal(a.ratesConfirmedAt,confirmed);
 const version=a.version;
 const bad=await c.request('/api/account-commands',{method:'POST',key:randomUUID(),body:{action:'account.update',id,version,account:{...account('Renamed card','credit_card','500'),rates:[{kind:'purchase',annualRateBps:2990,promoRateBps:0}]}}});
 assert.equal(bad.status,400);a=await find();assert.equal(a.version,version);assert.deepEqual(a.rates,rates);
 await updateAccount(c,id,{rates:[]});
 a=await find();assert.equal(a.rates,undefined);assert.equal(a.ratesSource,undefined);assert.equal(a.ratesConfirmedAt,undefined);
});
test('rates are rejected on non-debt accounts',async()=>{
 const c=await client(),[id]=await createAccounts(c,[account('Plain current')]);
 const r=await c.request('/api/account-commands',{method:'POST',key:randomUUID(),body:{action:'account.update',id,version:1,account:{...account('Plain current'),rates:[{kind:'purchase',annualRateBps:1000}]}}});
 assert.equal(r.status,400);
 assert.equal((await get(c,'/api/accounts')).accounts.find(a=>a.id===id).rates,undefined);
});
