import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const t=loadTs('lib/home/tidy.ts');
const {spendingByDay,spendingForMonth,tagMap}=loadTs('lib/home/spending.ts');
const {bankStyle,NEUTRAL_BANK}=loadTs('lib/ui/bank-style.ts');
const ev=(id,date,amountMinor,extra={})=>({id,name:id,date,amountMinor:String(amountMinor),account:null,paid:false,...extra});
const acct=(id,kind,signedMinor,extra={})=>({id,name:id,provider:'',kind,signedMinor:String(signedMinor),balanceMinor:String(signedMinor),version:1,...extra});
const tx=(id,date,amountMinor,tagId='tag-2',extra={})=>({id,name:id,date,amountMinor:String(amountMinor),account:null,tagId,...extra});

test('per-day allowance floors to whole pounds and needs a payday ahead',()=>{
  assert.equal(t.perDayAllowance(148620n,'2026-12-05','2026-12-26'),7000n); // £1,486.20 / 21 = £70.77 → £70
  assert.equal(t.perDayAllowance(148620n,'2026-12-05',null),null);
  assert.equal(t.perDayAllowance(148620n,'2026-12-05','2026-12-05'),null);
  assert.equal(t.perDayAllowance(-500n,'2026-12-05','2026-12-10'),0n);
  assert.equal(t.perDayAllowance(99n,'2026-12-05','2026-12-06'),0n);
});

test('per-day line: under £1 says so, nothing left or no payday omits it',()=>{
  assert.equal(t.perDayText(148620n,'2026-12-05','2026-12-26'),'£70 a day is safe to spend');
  assert.equal(t.perDayText(100n,'2026-12-05','2026-12-06'),'£1 a day is safe to spend');
  assert.equal(t.perDayText(99n,'2026-12-05','2026-12-06'),'Less than £1 a day until payday');
  assert.equal(t.perDayText(1999n,'2026-12-05','2026-12-26'),'Less than £1 a day until payday'); // £19.99 / 21 days
  assert.equal(t.perDayText(0n,'2026-12-05','2026-12-26'),null);
  assert.equal(t.perDayText(-500n,'2026-12-05','2026-12-26'),null);
  assert.equal(t.perDayText(148620n,'2026-12-05',null),null);
  assert.equal(t.perDayText(148620n,'2026-12-05','2026-12-05'),null);
  assert.equal(t.perDayText(1234567n,'2026-12-05','2026-12-06'),'£12,345 a day is safe to spend');
});

test('calendar: Monday-first blanks, day totals follow the month spending rules, bills only today/future',()=>{
  const tags=tagMap([]),dashboardTagIds=['tag-2','tag-4','tag-5'];
  const transactions=[tx('a','2026-12-01',-1200),tx('b','2026-12-01',-300,'tag-5'),tx('c','2026-12-02',-5000,'tag-2',{excludeFromReports:true}),
    tx('d','2026-12-02',-700,'tag-2',{transferId:'x'}),tx('e','2026-12-03',-900,'tag-6'),tx('f','2026-12-04',-6400),tx('g','2026-11-30',-100)];
  const spend=spendingByDay({transactions,tags,dashboardTagIds,month:'2026-12'});
  assert.deepEqual([...spend],[['2026-12-01',1500n],['2026-12-04',6400n]]);
  const month=spendingForMonth({transactions,tags,dashboardTagIds,month:'2026-12'});
  assert.equal([...spend.values()].reduce((a,b)=>a+b,0n),month.totalMinor);
  const days=t.calendarMonth({month:'2026-12',today:'2026-12-05',spend,events:[ev('Netflix','2026-12-15',-1099),ev('Old','2026-12-02',-100),ev('Paid','2026-12-20',-100,{paid:true}),ev('Pay','2026-12-26',100000)]});
  assert.equal(days.length,1+31); // 1 Dec 2026 is a Tuesday
  assert.equal(days[0],null);
  const d=(n)=>days[n];
  assert.equal(d(1).date,'2026-12-01');assert.equal(d(1).spentMinor,1500n);
  assert.equal(d(4).level,1);assert.ok(d(1).level>0&&d(1).level<1);
  assert.equal(d(5).today,true);assert.equal(d(6).future,true);
  assert.equal(d(15).billMinor,1099n);assert.equal(d(2).billMinor,0n);assert.equal(d(20).billMinor,0n);assert.equal(d(26).billMinor,0n);
  const feb=t.calendarMonth({month:'2027-02',today:'2027-02-01',spend:new Map(),events:[]});
  assert.equal(feb.filter(Boolean).length,28);assert.equal(feb[0].date,'2027-02-01'); // a Monday
});

test('bank colour lookup by provider or name with a neutral fallback',()=>{
  const cases={'Monzo':'monzo','Barclays Bank':'barclays','Revolut':'revolut','Aqua (NewDay)':'aqua','NewDay':'aqua','Capital One UK':'capital-one','American Express':'amex','Amex':'amex','Lloyds Bank':'lloyds','Halifax':'halifax','NatWest':'natwest','HSBC UK':'hsbc','Santander':'santander','Nationwide':'nationwide','TSB':'tsb','Starling Bank':'starling','Chase UK':'chase','First Direct':'first-direct','Endute Sandbox':'endute-sandbox','My Monzo joint':'monzo'};
  for(const [n,k] of Object.entries(cases))assert.equal(bankStyle(n).key,k,n);
  assert.equal(bankStyle('','Barclays current').key,'barclays');
  assert.equal(bankStyle('manual','Purchases card'),NEUTRAL_BANK);
  assert.equal(bankStyle(undefined,null),NEUTRAL_BANK);
});

test('coverage: single paying account, current-accounts total, or short',()=>{
  const accounts=[acct('Barclays','current',174055),acct('Monzo','current',27418),acct('Pot','savings',5000,{parentAccountId:'Monzo'}),acct('Off','current',900000,{included:false}),acct('Aqua','credit_card',-51230)];
  const one=t.billsCoverage({accounts,today:'2026-12-05',until:'2026-12-26',events:[ev('Netflix','2026-12-15',-1099,{account:'Barclays'}),ev('Water','2026-12-22',-3840,{account:'Barclays'}),ev('Late','2026-12-28',-14200,{account:'Barclays'})]});
  assert.deepEqual({payer:one.payer,covered:one.covered,due:one.dueMinor,avail:one.availableMinor,count:one.count},{payer:'Barclays',covered:true,due:4939n,avail:174055n,count:2});
  const mixed=t.billsCoverage({accounts,today:'2026-12-05',until:'2026-12-26',events:[ev('A','2026-12-10',-1000,{account:'Barclays'}),ev('B','2026-12-11',-1000,{account:'Monzo'})]});
  assert.equal(mixed.payer,null);assert.equal(mixed.availableMinor,201473n);assert.equal(mixed.covered,true);
  const unassigned=t.billsCoverage({accounts,today:'2026-12-05',until:'2026-12-26',events:[ev('A','2026-12-10',-1000)]});
  assert.equal(unassigned.payer,null);
  const short=t.billsCoverage({accounts,today:'2026-12-05',until:'2026-12-26',events:[ev('Rent','2026-12-01',-30000,{account:'Monzo'})]});
  assert.deepEqual({covered:short.covered,short:short.shortMinor,payer:short.payer},{covered:false,short:2582n,payer:'Monzo'});
  const exact=t.billsCoverage({accounts:[acct('M','current',1000)],today:'2026-12-05',until:'2026-12-26',events:[ev('X','2026-12-06',-1000,{account:'M'})]});
  assert.equal(exact.covered,true);assert.equal(exact.shortMinor,0n);
  const none=t.billsCoverage({accounts,today:'2026-12-05',until:'2026-12-26',events:[]});
  assert.equal(none.count,0);assert.equal(none.covered,true);
});

test('coverage summary: headline and line come from one check and never contradict',()=>{
  const two=[acct('Monzo','current',5000),acct('Barclays','current',200000)];
  // £300 of bills paid from Monzo (£50) is short even though Barclays has £2,000.
  const short=t.billsCoverage({accounts:two,today:'2026-12-05',until:'2026-12-26',events:[ev('Rent','2026-12-10',-20000,{account:'Monzo'}),ev('Gym','2026-12-12',-10000,{account:'Monzo'})]});
  assert.deepEqual({covered:short.covered,short:short.shortMinor,on:short.shortOn},{covered:false,short:25000n,on:['Monzo']});
  const s=t.coverageSummary(short,true);
  assert.deepEqual(s,{tone:'short',headline:'Short by £250.00 before payday on Monzo.',line:'Short by £250.00 before payday on Monzo'});
  assert.equal(t.coverageLine(short,true).text,s.line);
  // Monzo pays its own bills; an overdrawn Barclays with no bills does not make them short.
  const own=t.billsCoverage({accounts:[acct('Monzo','current',40000),acct('Barclays','current',-60000)],today:'2026-12-05',until:'2026-12-26',events:[ev('Rent','2026-12-10',-30000,{account:'Monzo'})]});
  assert.deepEqual(t.coverageSummary(own,true),{tone:'ok',headline:'Your bills before payday are covered.',line:'All covered by Monzo, £400 available'});
  // Overdrawn with no bills: no bill wording at all.
  const none=t.billsCoverage({accounts:[acct('Monzo','current',-5000)],today:'2026-12-05',until:'2026-12-26',events:[]});
  const n=t.coverageSummary(none,true);
  assert.deepEqual(n,{tone:'ok',headline:'Nothing due before payday.',line:'Nothing due before payday'});
  assert.equal(t.coverageSummary(none,false).headline,'Nothing due in the next 30 days.');
  // Unassigned bills count against the current accounts together.
  const loose=t.billsCoverage({accounts:two,today:'2026-12-05',until:'2026-12-26',events:[ev('Council','2026-12-10',-300000)]});
  assert.deepEqual({covered:loose.covered,short:loose.shortMinor,on:loose.shortOn},{covered:false,short:95000n,on:['your current accounts']});
  assert.equal(t.coverageSummary(loose,true).headline,'Short by £950.00 before payday on your current accounts.');
  // Two short payers are named together with the combined shortfall.
  const both=t.billsCoverage({accounts:[acct('Monzo','current',1000),acct('Barclays','current',2000)],today:'2026-12-05',until:'2026-12-26',events:[ev('A','2026-12-10',-3000,{account:'Monzo'}),ev('B','2026-12-11',-5000,{account:'Barclays'})]});
  assert.equal(t.coverageSummary(both,true).headline,'Short by £50.00 before payday on Monzo and Barclays.');
});

test('gauge fraction and tone',()=>{
  assert.deepEqual(t.gaugeState(75000n,25000n),{fraction:0.75,tone:'ok'});
  assert.deepEqual(t.gaugeState(25000n,75000n),{fraction:0.25,tone:'low'});
  assert.deepEqual(t.gaugeState(-1n,10000n),{fraction:0,tone:'negative'});
  assert.deepEqual(t.gaugeState(0n,0n),{fraction:0,tone:'low'});
  assert.deepEqual(t.gaugeState(5000n,0n),{fraction:1,tone:'ok'});
  assert.deepEqual(t.gaugeState(5000n,-300n),{fraction:1,tone:'ok'}); // net refunds never push past full
  assert.equal(t.litSegments(0,28),0);assert.equal(t.litSegments(0.001,28),1);assert.equal(t.litSegments(1,28),28);assert.equal(t.litSegments(0.5,28),14);
});

test('ring slices sum to 360, keep order, and drop icons under 4 %',()=>{
  const s=t.ringSlices([17121n,10856n,6910n,4682n,1100n,300n]);
  assert.equal(s[0].start,0);assert.equal(s.at(-1).end,360);
  for(let i=1;i<s.length;i++)assert.equal(s[i].start,s[i-1].end);
  const sweep=s.reduce((a,x)=>a+(x.end-x.start),0);assert.ok(Math.abs(sweep-360)<1e-9);
  assert.deepEqual(s.map(x=>x.icon),[true,true,true,true,false,false]);
  for(const x of s)assert.ok(x.mid>=x.start&&x.mid<=x.end);
  const one=t.ringSlices([500n]);assert.deepEqual([one[0].start,one[0].end,one[0].icon],[0,360,true]);
  const tiny=t.ringSlices([1000000n,1n]);assert.equal(tiny[1].end,360);assert.equal(tiny[1].icon,false);assert.ok(tiny[1].end-tiny[1].start<0.01);
  assert.deepEqual(t.ringSlices([0n,0n]).map(x=>x.end),[0,0]);
});

test('last payday from matching income, else a month before next payday, else the 1st',()=>{
  const recurring=[{name:'ACME PAYROLL',amountMinor:'245000',frequency:'Monthly',gapDays:30,next:'2026-12-26',account:null,count:3,direction:'in'}];
  const transactions=[tx('ACME PAYROLL','2026-10-26',245000,'tag-0'),tx('ACME PAYROLL','2026-11-26',245000,'tag-0'),tx('ACME PAYROLL','2026-12-26',245000,'tag-0')];
  assert.equal(t.lastPayday({today:'2026-12-05',transactions,recurring}),'2026-11-26');
  assert.equal(t.lastPayday({today:'2026-12-05',transactions:[],recurring:[],nextPayday:'2026-12-31'}),'2026-11-30');
  assert.equal(t.lastPayday({today:'2026-12-05',transactions:[],recurring:[]}),'2026-12-01');
  // A salary that arrived today with a time still counts as today's payday.
  assert.equal(t.lastPayday({today:'2026-12-05',transactions:[...transactions,tx('ACME PAYROLL','2026-12-05T09:14:00Z',245000,'tag-0')],recurring}),'2026-12-05');
});

test('cadence, money split, merchant tiles, wallet order and wording, day headings',()=>{
  assert.equal(t.cadenceText({date:'2026-12-15',frequency:'Monthly',interval:1}),'Every month, 15th');
  assert.equal(t.cadenceText({date:'2026-12-22',frequency:'Monthly'}),'Every month, 22nd');
  assert.equal(t.cadenceText({date:'2026-12-11',frequency:'Monthly',interval:3}),'Every 3 months, 11th');
  assert.equal(t.cadenceText({date:'2026-12-04',frequency:'Weekly',interval:2}),'Every 2 weeks, Friday');
  assert.equal(t.cadenceText({date:'2026-12-25',frequency:'One-off'}),'Once, 25 December');
  assert.equal(t.cadenceText({date:'2027-03-03',frequency:'Yearly'}),'Every year, 3 March');
  assert.deepEqual(t.splitMoney(148620n),{whole:'£1,486',pence:'.20'});
  assert.deepEqual(t.splitMoney(-5n),{whole:'−£0',pence:'.05'});
  assert.equal(t.merchantTile('Thames Water').initials,'TW');assert.equal(t.merchantTile('netflix.com').initials,'N');
  assert.equal(t.merchantTile('Tesco 1234 GB').color,t.merchantTile('TESCO').color);
  const ids=t.walletAccounts([acct('card','credit_card',-100),acct('cur','current',1),acct('pot','savings',1,{parentAccountId:'cur'}),acct('sav','savings',1),acct('off','current',1,{included:false})]).map(a=>a.id);
  assert.deepEqual(ids,['cur','sav','card']);
  assert.deepEqual(t.walletLine(acct('c','credit_card',-51230),'Credit card'),{line:'Credit card',minor:-51230n});
  assert.deepEqual(t.walletLine(acct('c','credit_card',200),'Credit card'),{line:'Credit card, in credit',minor:200n});
  assert.deepEqual(t.walletLine(acct('c','credit_card',0),'Credit card'),{line:'Credit card',minor:0n});
  assert.deepEqual(t.walletLine(acct('c','current',-200),'Current account'),{line:'Current account',minor:-200n});
  assert.equal(t.dayHeading('2026-12-05','2026-12-05'),'Today');assert.equal(t.dayHeading('2026-12-04','2026-12-05'),'Yesterday');
  assert.equal(t.dayHeading('2026-12-01','2026-12-05'),'Tuesday 1 December');
});
test('account subtitle only says what the name does not',async()=>{
 const {accountSubtitle}=(await import('./helpers/load-ts.mjs')).loadTs('lib/home/tidy.ts');
 assert.equal(accountSubtitle('Barclays current account','Barclays','Current account'),'');
 assert.equal(accountSubtitle('Everyday','Barclays','Current account'),'Barclays, current account');
 assert.equal(accountSubtitle('Monzo bills','Monzo','Savings pot','Monzo current'),'Savings pot, pot of Monzo current');
 assert.equal(accountSubtitle('Aqua card','NewDay','Credit card'),'NewDay, credit card');
});

test('coverage line: nothing due, covered by one account or all, short',()=>{
  const base={count:2,covered:true,payer:'Barclays',availableMinor:174055n,shortMinor:0n};
  assert.deepEqual(t.coverageLine(base,true),{tone:'ok',text:'All covered by Barclays, £1,740 available'});
  assert.deepEqual(t.coverageLine({...base,payer:null},true),{tone:'ok',text:'All covered by your current accounts, £1,740 available'});
  assert.deepEqual(t.coverageLine({...base,covered:false,shortMinor:2582n},true),{tone:'short',text:'Short by £25.82 before payday'});
  assert.deepEqual(t.coverageLine({...base,covered:false,shortMinor:2582n},false),{tone:'short',text:'Short by £25.82 in the next 30 days'});
  assert.deepEqual(t.coverageLine({...base,count:0},false),{tone:'ok',text:'Nothing due in the next 30 days'});
});

test('bills window: manual payday first, else detected after today, else 30 days',()=>{
  const recurring=[{name:'ACME PAYROLL',amountMinor:'245000',frequency:'Monthly',gapDays:30,next:'2026-12-26',account:null,count:3,direction:'in'}];
  assert.deepEqual(t.billsWindow({today:'2026-12-05',events:[],recurring,payday:null}),{payday:{date:'2026-12-26',name:'ACME PAYROLL',source:'detected'},until:'2026-12-26'});
  assert.equal(t.billsWindow({today:'2026-12-05',events:[],recurring,payday:{mode:'manual',next:'2026-12-19',frequency:'monthly'}}).until,'2026-12-19');
  assert.deepEqual(t.billsWindow({today:'2026-12-05',events:[],recurring:[],payday:null}),{payday:null,until:'2027-01-04'});
  // A payday today counts as passed: the window runs to the next one.
  assert.equal(t.billsWindow({today:'2026-12-05',events:[ev('Pay','2026-12-05',1000),ev('Pay2','2026-12-20',1000)],recurring:[],payday:null}).until,'2026-12-20');
});
test('available money is rounded down, never up',()=>{assert.equal(t.floorPounds(174055n),'£1,740');assert.equal(t.floorPounds(99n),'£0');assert.equal(t.floorPounds(-150n),'−£2');});
