import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {tagMap}=loadTs('lib/home/spending.ts');
const m=loadTs('lib/bills/model.ts');
const ev=(id,date,amountMinor,extra={})=>({id,name:id,date,amountMinor:String(amountMinor),account:'a1',paid:false,...extra});
const acct=(id,signedMinor)=>({id,name:id,provider:'X',kind:'current',signedMinor:String(signedMinor)});
const input=(o={})=>({...m.blankInput('2026-12-05','a1'),name:'Rent',amount:'50',...o});
test('amount parsing is exact pence within server bounds',()=>{
  assert.equal(m.parseAmount('12.3'),1230n);assert.equal(m.parseAmount('1000000'),100000000n);
  for(const bad of ['0','0.00','-5','1.234','abc','1000000.01','']) assert.equal(m.parseAmount(bad),null,bad);
});
test('validation mirrors the server',()=>{
  const ids=new Set(['a1']);
  assert.equal(m.validatePrediction(input(),true,ids),null);
  assert.match(m.validatePrediction(input({name:' '}),true,ids),/name/);
  assert.match(m.validatePrediction(input({account:'zz'}),true,ids),/account/);
  assert.match(m.validatePrediction(input({date:'2026-02-30'}),true,ids),/date/);
  assert.match(m.validatePrediction(input({frequency:'Monthly',count:25}),true,ids),/occurrences/);
  assert.match(m.validatePrediction(input({frequency:'Monthly',end:'2026-12-01'}),true,ids),/end/);
  assert.equal(m.validatePrediction(input({count:99}),false,ids),null); // edits ignore series fields
});
test('command builders carry version, sign and only needed fields',()=>{
  const set={version:7,selectedAccounts:[]};
  const c=m.buildCreate(set,input({frequency:'Monthly',weekdays:[3,1]}));
  assert.deepEqual(c,{action:'prediction.create',version:7,details:{name:'Rent',amount:'-50',date:'2026-12-05',account:'a1',frequency:'Monthly',interval:1,count:3,weekdays:[],end:''}});
  assert.deepEqual(m.buildCreate(set,input({frequency:'Weekly',weekdays:[3,1],direction:'in'})).details.weekdays,[1,3]);
  assert.equal(m.buildCreate(set,input({frequency:'One-off',count:9})).details.count,1);
  const e=ev('e1','2026-12-09',-1250,{seriesId:'s'});
  const u=m.buildUpdate(set,'e1','following',m.inputFromEvent(e));
  assert.deepEqual(u,{action:'prediction.update',version:7,id:'e1',scope:'following',details:{name:'e1',amount:'-12.50',date:'2026-12-09',account:'a1'}});
  assert.deepEqual(m.buildPaid(set,e),{action:'prediction.paid',version:7,id:'e1',paid:true});
  assert.equal(m.buildPaid(set,{...e,paid:true}).paid,false);
  assert.deepEqual(m.buildRemove(set,'e1','all'),{action:'prediction.remove',version:7,id:'e1',scope:'all'});
  assert.deepEqual(m.buildSelection(set,['a1']),{action:'planner.selection',version:7,accounts:['a1']});
});
test('suggestion draft rolls forward, maps fortnightly and falls back to a known account',()=>{
  const item={name:'DWP',amountMinor:'25040',frequency:'Fortnightly',gapDays:14,next:'2026-11-25',account:'gone',count:3,direction:'in'};
  const d=m.suggestionDraft(item,'2026-12-03',['a1']);
  assert.deepEqual([d.date,d.frequency,d.interval,d.direction,d.amount,d.account],['2026-12-09','Weekly',2,'in','250.40','a1']);
  assert.equal(m.suggestionDraft({...item,frequency:'Monthly',gapDays:30,account:'a1'},'2026-12-03',['a1']).account,'a1');
});
test('transaction draft copies description and amount only',()=>{
  const d=m.transactionDraft({id:'t',name:'Netflix',date:'2026-12-01',amountMinor:'-1099',account:'a1',tagId:'x'},'2026-12-05',['a1']);
  assert.deepEqual([d.name,d.amount,d.direction,d.date,d.frequency],['Netflix','10.99','out','2026-12-05','One-off']);
  const rows=m.draftableTransactions([{id:'1',name:'a',date:'2026-12-01',amountMinor:'-1'},{id:'2',name:'b',date:'2026-12-02',amountMinor:'-1',transferId:'t'},{id:'3',name:'c',date:'2026-12-03',amountMinor:'-1',bankMovement:{}},{id:'4',name:'d',date:'2026-12-04',amountMinor:'0'}]);
  assert.deepEqual(rows.map(r=>r.id),['1']);
});
test('suggestions carry category and offer Income tagging for incoming only',()=>{
  const tags=tagMap([]);
  const tx=(o)=>({id:Math.random().toString(36),name:'Acme Ltd',date:'2026-11-01',account:'a1',tagId:'uncategorised',...o,amountMinor:String(o.amountMinor)});
  const items=[{name:'Acme Ltd',amountMinor:'100000',frequency:'Monthly',gapDays:30,next:'2026-12-01',account:'a1',count:2,direction:'in'},{name:'Gym',amountMinor:'2000',frequency:'Monthly',gapDays:30,next:'2026-12-01',account:'a1',count:2,direction:'out'}];
  const out=m.describeSuggestions(items,[tx({amountMinor:100000}),tx({name:'Gym GBR',amountMinor:-2000,tagId:'tag-5'})],tags);
  assert.equal(out[0].canTagIncome,true);assert.equal(out[1].canTagIncome,false);
  assert.equal(m.describeSuggestions(items.slice(0,1),[tx({amountMinor:100000,tagId:'tag-0'})],tags)[0].canTagIncome,false);
});
test('list shows selected accounts, unassigned only when showing all, grouped by date with totals',()=>{
  const events=[ev('a','2026-12-10',-500),ev('b','2026-12-10',2000),ev('c','2026-12-04',-100,{account:'other'}),ev('d','2026-12-02',-300,{account:null}),ev('p','2026-12-10',-900,{paid:true})];
  assert.deepEqual(m.visibleEvents(events,['a1'],false).map(e=>e.id),['a','b','p']);
  assert.deepEqual(m.visibleEvents(events,['a1'],true).map(e=>e.id),['d','c','a','b','p']);
  const [g]=m.groupByDate(m.visibleEvents(events,['a1'],false),'2026-12-08');
  assert.deepEqual([g.date,g.inMinor,g.outMinor,g.overdue,g.rows.length],['2026-12-10',2000n,-500n,false,3]);
  assert.equal(m.groupByDate([ev('o','2026-12-01',-1)],'2026-12-08')[0].overdue,true);
});
test('30-day projection counts overdue on day one, ignores paid, other accounts and beyond the window',()=>{
  const accounts=[acct('a1',100000),acct('b',999999)];
  const events=[ev('late','2026-12-01',-2000),ev('in','2026-12-10',5000),ev('far','2027-01-04',-7000),ev('paid','2026-12-06',-100,{paid:true}),ev('other','2026-12-06',-100,{account:'b'}),ev('orphan','2026-12-06',-100,{account:null})];
  const p=m.projection(accounts,events,['a1'],'2026-12-05');
  assert.equal(p.openingMinor,100000n);assert.equal(p.closingMinor,103000n);assert.equal(p.inMinor,5000n);assert.equal(p.outMinor,-2000n);
  assert.equal(p.points.length,31);assert.equal(p.points[0],100000n);assert.equal(p.points[1],98000n);
  assert.equal(p.end,'2027-01-04');
});
