import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
process.env.VELOQUID_PUSH_ENABLED='true';process.env.VELOQUID_VAPID_PUBLIC_KEY='P'.repeat(87);process.env.VELOQUID_VAPID_SUBJECT='https://veloquid.example';
const owner='11111111-1111-4111-8111-111111111111',acct='99999999-9999-4999-8999-999999999999';
const claims=new Set(),notes=[];let world,deliver=true;
const london=(d=new Date())=>d.toLocaleDateString('en-CA',{timeZone:'Europe/London'});
const send=loadTs('lib/server/push/send.ts',{'web-push':{},'lib/server/db.ts':{forOwner:async(o,f)=>f({})},'lib/server/preference-storage.ts':{loadPreferences:async()=>null},'lib/server/push/storage.ts':{}});
const events=loadTs('lib/server/push/events.ts',{
 'lib/server/db.ts':{forOwner:async(o,f)=>f({})},
 'lib/server/ledger-storage.ts':{loadLedger:async()=>({version:1,transactions:world.transactions})},
 'lib/server/budget-storage.ts':{loadBudgets:async()=>world.budgets},
 'lib/server/planner-storage.ts':{loadPlanner:async()=>({events:world.events,selectedAccounts:[]})},
 'lib/server/preference-storage.ts':{loadPreferences:async()=>({version:1,data:world.prefs})},
 'lib/server/tags.ts':{loadTags:async()=>({tags:[],rules:[]})},
 'lib/server/endute/storage.ts':{endutePresent:async()=>Boolean(world.endute),loadWorkspace:async()=>({data:{sources:world.endute?.sources??[],accounts:world.endute?.accounts??[],mappings:world.endute?.mappings??(world.endute?.accounts??[]).map(a=>({endAccountId:a.id}))}})},
 'lib/server/monzo/storage.ts':{monzoSchemaReady:async()=>true,listMonzoStates:async()=>[{data:{sources:world.transactions.map(t=>({ledgerId:t.id}))}}]},
 'lib/server/push/storage.ts':{pushSchemaReady:async()=>true,prunePushSent:async()=>{},claimSent:async(c,o,k)=>{if(claims.has(k))return false;claims.add(k);return true;},releaseSent:async(c,o,k)=>{claims.delete(k);}},
 'lib/server/push/send.ts':{typeAllowed:send.typeAllowed,notify:async(o,type,message)=>{notes.push({type,message});return deliver;}},
});
const today=london(),tomorrow=new Date(Date.parse(today+'T12:00:00Z')+86400000).toISOString().slice(0,10);
const tx=(id,name,amountMinor,extra={})=>({id,name,date:today,amountMinor,account:acct,tagId:'tag-2',notes:'',affectsBalance:true,...extra});
const fresh=(over={})=>{claims.clear();notes.length=0;deliver=true;world={transactions:[],events:[],prefs:{notifications:true,billReminders:true},budgets:{version:0,budgets:[],duration:'Monthly',start:today.slice(0,7)+'-01'},...over};};
test('first run records existing transactions silently; later ones notify',async()=>{
 fresh({transactions:[tx('t1','Old shop','-500')]});
 await events.notifyAfterRefresh(owner);assert.equal(notes.length,0);
 world.transactions.push(tx('t2','Tesco','-1230'));
 await events.notifyAfterRefresh(owner);
 assert.equal(notes.length,1);assert.equal(notes[0].message.body,'£12.30 at Tesco');assert.equal(notes[0].message.route,'#transactions');
 await events.notifyAfterRefresh(owner);assert.equal(notes.length,1,'already announced');
});
test('several new transactions coalesce into one notification; hide-amounts and account ids stay out',async()=>{
 fresh();await events.notifyAfterRefresh(owner);
 world.transactions.push(tx('a','A','-100'),tx('b','B','-200'),tx('c','C','500'));
 await events.notifyAfterRefresh(owner);
 assert.equal(notes.length,1);assert.equal(notes[0].message.body,'3 new transactions');
 fresh();await events.notifyAfterRefresh(owner);world.prefs.pushHideAmounts=true;world.transactions.push(tx('d','Tesco','-1230'));
 await events.notifyAfterRefresh(owner);
 assert.equal(notes[0].message.body,'New transaction');
 assert.ok(!JSON.stringify(notes).includes(acct));
});
test('transfers, pots and excluded rows are never announced',async()=>{
 fresh();await events.notifyAfterRefresh(owner);
 world.transactions.push(tx('x1','Move','-100',{transferId:'z'}),tx('x2','Pot','-100',{bankMovement:{kind:'pot_transfer',potName:'p'}}),tx('x3','Topup','100',{excludeFromReports:true}),tx('x4','Zero','0'));
 await events.notifyAfterRefresh(owner);assert.equal(notes.length,0);
});
const bill=(extra={})=>({id:'bill1',name:'Rent',amountMinor:'-50000',date:tomorrow,account:null,paid:false,...extra});
const at=(iso)=>new Date(iso);
// Dec 2026 is GMT, so London time equals UTC; use that date for the injected clock.
const noon=at(today+'T10:30:00Z'); // 10:30Z is 10:30 (GMT) or 11:30 (BST) in London: inside the window either way
test('bill due tomorrow: sent once per item per day, honouring billReminders and paid',async()=>{
 fresh({events:[bill()]});
 await events.dailyChecks(owner,noon);
 assert.equal(notes.filter(n=>n.type==='bills').length,1);assert.equal(notes[0].message.title,'Bill due tomorrow');assert.match(notes[0].message.body,/Rent · £500\.00/);
 await events.dailyChecks(owner,noon);assert.equal(notes.filter(n=>n.type==='bills').length,1);
 fresh({events:[bill({paid:true}),bill({id:'b2',date:today})]});await events.dailyChecks(owner,noon);assert.equal(notes.length,0);
 fresh({events:[bill()],prefs:{notifications:true,billReminders:false}});await events.dailyChecks(owner,noon);assert.equal(notes.length,0);
 fresh({events:[bill()],prefs:{notifications:true,billReminders:true,pushHideAmounts:true}});await events.dailyChecks(owner,noon);assert.equal(notes[0].message.title,'A bill is due tomorrow');assert.ok(!JSON.stringify(notes).includes('Rent')&&!JSON.stringify(notes).includes('500'));
 fresh({events:[bill(),bill({id:'b2',name:'Gas'})]});await events.dailyChecks(owner,noon);assert.equal(notes[0].message.title,'2 bills due tomorrow');
});
test('payday tomorrow notifies once; other days do not',async()=>{
 fresh({prefs:{notifications:true,billReminders:true,payday:{mode:'manual',next:tomorrow,frequency:'monthly'}}});
 await events.dailyChecks(owner,noon);await events.dailyChecks(owner,noon);
 assert.equal(notes.filter(n=>n.type==='payday').length,1);
 fresh({prefs:{notifications:true,billReminders:true,payday:{mode:'manual',next:'2030-01-15',frequency:'monthly'}}});
 await events.dailyChecks(owner,noon);assert.equal(notes.length,0);
});
test('reminders only go out in UK daytime (09:00 to 20:59), including BST',async()=>{
 // Fixed dates so the clock arithmetic is exact: Dec is GMT (London = UTC), July is BST (London = UTC+1).
 fresh({events:[bill({date:'2026-12-05'})]});
 await events.dailyChecks(owner,at('2026-12-04T08:59:00Z'));assert.equal(notes.length,0);
 await events.dailyChecks(owner,at('2026-12-04T21:00:00Z'));assert.equal(notes.length,0);
 await events.dailyChecks(owner,at('2026-12-04T20:59:00Z'));assert.equal(notes.length,1);
 fresh({events:[bill({date:'2026-07-05'})]});
 await events.dailyChecks(owner,at('2026-07-04T07:59:00Z'));assert.equal(notes.length,0);
 await events.dailyChecks(owner,at('2026-07-04T08:00:00Z'));assert.equal(notes.length,1);
 fresh({events:[bill({date:'2026-07-05'})]});
 await events.dailyChecks(owner,at('2026-07-04T19:59:00Z'));assert.equal(notes.length,1);
 fresh({events:[bill({date:'2026-07-05'})]});
 await events.dailyChecks(owner,at('2026-07-04T20:00:00Z'));assert.equal(notes.length,0);
});
test('an undelivered reminder releases its claim and retries; a delivered one does not',async()=>{
 fresh({events:[bill()]});deliver=false;
 await events.dailyChecks(owner,noon);assert.equal(notes.length,1);
 deliver=true;await events.dailyChecks(owner,noon);assert.equal(notes.length,2,'retried after release');
 await events.dailyChecks(owner,noon);assert.equal(notes.length,2,'delivered once, not repeated');
});
test('budget over its limit notifies once per period and is silent on the first run',async()=>{
 const budgets=(limit)=>({version:1,budgets:[{id:'bg1',name:'Food',limitMinor:limit,tagIds:['tag-2'],color:'#fff'}],duration:'Monthly',start:today.slice(0,7)+'-01'});
 fresh({transactions:[tx('s1','Shop','-5000')],budgets:budgets('10000')});
 await events.notifyAfterRefresh(owner);assert.equal(notes.length,0);
 world.transactions.push(tx('s2','Shop','-9000'));
 await events.notifyAfterRefresh(owner);
 const over=notes.filter(n=>n.type==='budgets');
 assert.equal(over.length,1);assert.equal(over[0].message.route,'#budgets');assert.match(over[0].message.body,/Food/);
 await events.notifyAfterRefresh(owner);assert.equal(notes.filter(n=>n.type==='budgets').length,1);
 for(const n of notes)assert.ok(['#dashboard','#transactions','#budgets','#planner','#accounts'].includes(n.message.route));
});

test('hide setting removes bill, payday, budget and merchant names from titles and bodies',async()=>{
 const hide={notifications:true,billReminders:true,pushHideAmounts:true,payday:{mode:'manual',next:tomorrow,frequency:'monthly'}};
 fresh({events:[bill({name:'SecretLandlord'}),bill({id:'b2',name:'SecretGas'})],prefs:hide});
 await events.dailyChecks(owner,noon);
 assert.deepEqual(notes.map(n=>n.message.title).sort(),['2 bills are due tomorrow','Reminder for tomorrow']);
 fresh({events:[bill({name:'SecretLandlord'})],prefs:hide});await events.dailyChecks(owner,noon);
 assert.ok(notes.some(n=>n.message.title==='A bill is due tomorrow'));
 assert.ok(!JSON.stringify(notes).includes('Secret')&&!/£|Payday/.test(JSON.stringify(notes)));
 const budgets=(n)=>({version:1,duration:'Monthly',start:today.slice(0,7)+'-01',budgets:Array.from({length:n},(_,i)=>({id:'bg'+i,name:'SecretBudget'+i,limitMinor:'10000',tagIds:['tag-2'],color:'#fff'}))});
 for(const [n,title] of [[1,'A budget is over its limit'],[2,'2 budgets are over their limits']]){
  fresh({transactions:[tx('s1','SecretShop','-100')],budgets:budgets(n),prefs:hide});await events.notifyAfterRefresh(owner);
  world.transactions.push(tx('s2','SecretShop','-20000'));await events.notifyAfterRefresh(owner);
  const msgs=notes.filter(x=>x.type==='budgets');assert.equal(msgs.length,1);assert.equal(msgs[0].message.title,title);
  assert.ok(!JSON.stringify(notes).includes('Secret')&&!/£/.test(JSON.stringify(notes)));
 }
 fresh();await events.notifyAfterRefresh(owner);world.prefs=hide;world.transactions.push(tx('m','SecretMerchant','-1230'));await events.notifyAfterRefresh(owner);
 assert.equal(notes[0].message.body,'New transaction');assert.ok(!JSON.stringify(notes).includes('Secret'));
});
test('dailyChecks does not run the budget check (the scheduler does, once per tick)',async()=>{
 fresh({transactions:[]});let loads=0;const orig=world.budgets;Object.defineProperty(world,'budgets',{get(){loads++;return orig;},configurable:true});
 await events.dailyChecks(owner,noon);assert.equal(loads,0);
});

test('Endute imports are announced through the same pipeline; consent reminders respect bankConsent',async()=>{
 const due=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
 fresh({transactions:[tx('e0','Old',"-100")],endute:{sources:[{ledgerId:'e0'},{ledgerId:'e1'}],accounts:[{id:'a1',institution:'Barclays',consentRenewalDue:due,sandbox:false}]}});
 await events.notifyAfterRefresh(owner);assert.equal(notes.length,0);
 world.transactions.push(tx('e1','Costa','-350'));await events.notifyAfterRefresh(owner);assert.equal(notes.length,1);assert.equal(notes[0].message.body,'£3.50 at Costa');
 notes.length=0;await events.dailyChecks(owner,new Date(Date.now()+0));
 const h=Number(new Date().toLocaleString('en-GB',{timeZone:'Europe/London',hour:'2-digit',hour12:false}));
 if(h>=9&&h<=20){assert.equal(notes.filter(n=>n.type==='bankConsent').length,1);notes.length=0;await events.dailyChecks(owner);assert.equal(notes.filter(n=>n.type==='bankConsent').length,0,'once per tier');}
 fresh({endute:{sources:[],accounts:[{institution:'Barclays',consentRenewalDue:due,sandbox:false}]},prefs:{notifications:true,billReminders:true,pushTypes:{bankConsent:false}}});
 await events.dailyChecks(owner);assert.equal(notes.filter(n=>n.type==='bankConsent').length,0);
});
test('imported rows (affectsBalance false, as Monzo and Endute both write them) are announced; consent reminders only for linked accounts',async()=>{
 const due=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
 fresh({transactions:[],endute:{sources:[{ledgerId:'m1'},{ledgerId:'e1'}],accounts:[],mappings:[]}});
 await events.notifyAfterRefresh(owner);assert.equal(notes.length,0);
 world.transactions.push(tx('m1','Monzo shop','-100',{affectsBalance:false}),tx('e1','Endute shop','-200',{affectsBalance:false}));
 await events.notifyAfterRefresh(owner);assert.equal(notes.length,1);assert.match(notes[0].message.body,/new transactions/,'affectsBalance:false rows are no longer skipped');
});
