import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {buildSpendChart,dailyCategorySpend,daysInMonth,chartSummary,chartDayLabel}=loadTs('lib/spending/chart.ts');
const {tagMap,spendingForMonth,spendingBetween,BUILTIN_TAGS}=loadTs('lib/home/spending.ts');
let n=0;
const tx=(date,pounds,tagId='tag-2',o={})=>({id:'t'+(n++),name:'X',date,amountMinor:String(Math.round(pounds*100)),account:null,tagId,...o});
const tags=tagMap([]);
const ids=BUILTIN_TAGS.map(t=>t.id);
const build=(transactions,month='2026-12',today='2026-12-10')=>buildSpendChart({transactions,tags,dashboardTagIds:ids,month,today});
const has=(c,id)=>c.callouts.find(x=>x.id===id);

test('daysInMonth handles Feb, leap years and 31-day months',()=>{
  assert.equal(daysInMonth('2026-02'),28);assert.equal(daysInMonth('2028-02'),29);
  assert.equal(daysInMonth('2026-04'),30);assert.equal(daysInMonth('2026-12'),31);
});
test('chartDayLabel and chartSummary',()=>{
  assert.match(chartDayLabel('2026-12-03'),/Thu.*3.*Dec/);
  const c=build([tx('2026-12-02',-30)]);
  assert.equal(chartSummary(c),'Spent £30.00 so far across 10 days, projected £30.00 by month end.');
  assert.equal(chartSummary(build([tx('2026-11-02',-30)],'2026-11')),'Spent £30.00 so far across 30 days.');
});
test('cumulative series with refunds, transfers and excluded rows',()=>{
  const c=build([
    tx('2026-12-01',-10),tx('2026-12-01',-5.5),tx('2026-12-03',-20),tx('2026-12-03',4,'tag-2'),   // refund reduces
    tx('2026-12-04',-99,'tag-2',{transferId:'x'}),tx('2026-12-04',-99,'tag-2',{excludeFromReports:true}),
    tx('2026-12-05',50,'tag-0'),                                                                   // income ignored
    tx('2026-12-06',-7,'uncategorised',{bankMovement:{kind:'pot_transfer',potName:'P'}}),          // pot not in dashboard tags
  ]);
  assert.equal(c.days.length,31);
  assert.equal(c.days[0].dailyMinor,1550n);
  assert.equal(c.days[2].dailyMinor,1600n);
  assert.equal(c.days[3].dailyMinor,0n);
  assert.equal(c.days[9].cumMinor,3150n);
  assert.equal(c.days[10].cumMinor,null);
  assert.equal(c.totalMinor,3150n);
  assert.equal(c.todayDay,10);
});
test('February axis lengths incl. leap year',()=>{
  assert.equal(build([],'2026-02','2026-12-10').days.length,28);
  assert.equal(build([],'2028-02','2028-03-01').days.length,29);
  assert.equal(build([],'2028-02','2028-03-01').last.length,29);
});
test('past month is complete with no today marker; future month empty',()=>{
  const p=build([tx('2026-11-30',-12)],'2026-11');
  assert.equal(p.todayDay,null);assert.equal(p.days[29].cumMinor,1200n);assert.equal(p.projection,null);
  assert.equal(build([],'2027-01').totalMinor,0n);
});
test('last-month curve shares the axis and carries flat',()=>{
  const c=build([tx('2026-11-30',-12),tx('2026-11-02',-3)]);
  assert.equal(c.last.length,31);assert.equal(c.last[0],0n);assert.equal(c.last[1],300n);assert.equal(c.last[30],1500n);
});
test('projection fallback (no usual): current month only, from day 7, one-off counted once',()=>{
  const spend=[tx('2026-12-01',-10),tx('2026-12-02',-10)];
  assert.equal(build(spend,'2026-12','2026-12-06').projection,null);
  const c=build(spend,'2026-12','2026-12-07');   // £10 is 50% of spend: counted once, rest paced
  assert.equal(c.projectedTotalMinor,1000n+(1000n*31n+3n)/7n);
  assert.equal(c.projection.length,25);assert.equal(c.projection[0],2000n);assert.equal(c.projection.at(-1),c.projectedTotalMinor);
  const even=build([tx('2026-12-01',-10),tx('2026-12-02',-10),tx('2026-12-03',-10)],'2026-12','2026-12-07'); // each 33% (<40%): plain linear
  assert.equal(even.projectedTotalMinor,(3000n*31n+3n)/7n);
  assert.equal(build(spend,'2026-11','2026-12-10').projection,null);
  assert.equal(build([],'2026-12','2026-12-10').projection,null);
});
test('projection with usual history follows the usual curve shape',()=>{
  const c=build([tx('2026-11-05',-100),tx('2026-10-05',-300),tx('2026-12-02',-50)],'2026-12','2026-12-03');
  assert.equal(c.projection[0],5000n);                       // today's actual
  assert.equal(c.projection[1],5000n);                       // day 4: usual flat
  assert.equal(c.projection[2],5000n+20000n);                // day 5: usual steps up by £200
  assert.equal(c.projectedTotalMinor,25000n);
  assert.equal(c.projection.length,29);
});
test('rent-sized one-off on day 1 does not inflate the projection or trigger "more than usual"',()=>{
  const month=(m)=>[tx(m+'-01',-950,'tag-1'),tx(m+'-05',-107.5),tx(m+'-12',-107.5),tx(m+'-20',-107.5),tx(m+'-27',-107.5)];
  const t=[...month('2026-11'),...month('2026-10'),...month('2026-09'),...month('2026-08'),tx('2026-12-01',-950,'tag-1'),tx('2026-12-03',-30)];
  const c=build(t,'2026-12','2026-12-04');
  const usualTotal=c.usual.at(-1);assert.equal(usualTotal,138000n);
  const diff=c.projectedTotalMinor-usualTotal;
  assert.ok((diff<0n?-diff:diff)*100n<=usualTotal*15n,String(c.projectedTotalMinor));
  assert.equal(c.projectedTotalMinor,98000n+138000n-95000n);
  assert.equal(c.callouts.some(x=>x.id==='pace'&&/more than usual/.test(x.text)),false);
  // fallback with no history: rent on the 1st is not multiplied
  const f=build([tx('2026-12-01',-950,'tag-1'),tx('2026-12-03',-30),tx('2026-12-06',-40)],'2026-12','2026-12-08');
  assert.equal(f.projectedTotalMinor,95000n+(7000n*31n+4n)/8n);
});
test('usual curve needs 2 months and averages only months with spend',()=>{
  const one=build([tx('2026-11-05',-100)]);assert.equal(one.usual,null);
  const two=build([tx('2026-11-05',-100),tx('2026-10-05',-300)]);
  assert.equal(two.usualMonths,2);assert.equal(two.usual[30],20000n);assert.equal(two.usual[0],0n);assert.equal(two.usual[4],20000n);
  // a spend-free month (Sep) in the window is excluded from the average
  const gap=build([tx('2026-11-05',-100),tx('2026-10-05',-300),tx('2026-08-05',-900)]);
  assert.equal(gap.usualMonths,2);assert.equal(gap.usual[30],20000n);
  const three=build([tx('2026-11-05',-100),tx('2026-10-05',-300),tx('2026-09-05',-500)]);
  assert.equal(three.usualMonths,3);assert.equal(three.usual[30],30000n);
});
const hist=(nov,oct,extra=[])=>[tx('2026-11-05',-nov),tx('2026-10-05',-oct),...extra];
test('pace callout thresholds (£10 and 10% of usual)',()=>{
  // usual 200 (all spent by day 5); spending £350 -> projection 350, +150: meaningful
  const c=build(hist(100,300,[tx('2026-12-02',-350)]));
  assert.equal(has(c,'pace').tone,'up');assert.match(has(c,'pace').text,/On track to spend £350\.00 this month \(£150\.00 more than usual\)/);
  // usual 1000: gap must be >= £100 (10%)
  assert.equal(has(build(hist(1000,1000,[tx('2026-12-02',-1099)])),'pace'),undefined);
  assert.ok(has(build(hist(1000,1000,[tx('2026-12-02',-1100)])),'pace'));
  assert.equal(has(build(hist(1000,1000,[tx('2026-12-02',-901)])),'pace'),undefined);
  assert.equal(has(build(hist(1000,1000,[tx('2026-12-02',-900)])),'pace').tone,'down');
  // under £10 gap with tiny usual
  assert.equal(has(build(hist(10,10,[tx('2026-12-02',-19.99)])),'pace'),undefined);
  assert.ok(has(build(hist(10,10,[tx('2026-12-02',-20)])),'pace'));
});
test('pace callout without history needs day 7',()=>{
  assert.equal(has(build([tx('2026-12-06',-100)],'2026-12','2026-12-06'),'pace'),undefined);
  assert.equal(has(build([tx('2026-12-06',-100)],'2026-12','2026-12-07'),'pace').tone,'neutral');
});
test('past-month pace callout reads "You spent"',()=>{
  const c=build([tx('2026-11-05',-500),tx('2026-10-05',-100),tx('2026-09-05',-100)],'2026-11');
  assert.match(has(c,'pace').text,/^You spent £500\.00 in total \(£400\.00 more than usual\)$/);
});
test('category callout thresholds (avg £20, gap £15, 25%)',()=>{
  const base=(now,avg)=>build([tx('2026-11-03',-avg,'tag-5'),tx('2026-10-03',-avg,'tag-5'),tx('2026-12-03',-now,'tag-5')]);
  const c=base(140,100);assert.equal(has(c,'category').text,'Eating out is 40% above your 2-month average so far');assert.equal(has(c,'category').tone,'up');
  assert.equal(has(base(124,100),'category'),undefined);           // 24% just below
  assert.ok(has(base(125,100),'category'));                        // 25% just above
  assert.equal(has(base(19,19),'category'),undefined);             // avg below £20
  assert.equal(has(base(34,19.99),'category'),undefined);          // avg below £20
  assert.equal(has(base(34.99,20),'category'),undefined);          // gap 14.99 (<£15)
  assert.ok(has(base(35,20),'category'));
  assert.equal(has(base(60,100),'category').tone,'down');
});
test('quiet-category callout needs day 5 and zero spend',()=>{
  const h=[tx('2026-11-03',-50,'tag-2'),tx('2026-10-03',-50,'tag-2'),tx('2026-12-02',-1,'tag-5')];
  assert.equal(has(build(h,'2026-12','2026-12-04'),'quiet'),undefined);
  assert.equal(has(build(h,'2026-12','2026-12-05'),'quiet').text,'No spending in Groceries yet');
  assert.equal(has(build([...h,tx('2026-12-02',-1,'tag-2')],'2026-12','2026-12-05'),'quiet'),undefined);
});
test('biggest-day callout thresholds (£20 and 1/5 of total)',()=>{
  const c=build([tx('2026-12-03',-20),tx('2026-12-04',-80)]);
  assert.equal(has(c,'biggest').text,`Biggest day: ${chartDayLabel('2026-12-04')} £80.00`);
  assert.equal(has(build([tx('2026-12-03',-19.99)]),'biggest'),undefined);
  assert.ok(has(build([tx('2026-12-03',-20)]),'biggest'));
  assert.equal(has(build([tx('2026-12-03',-20),tx('2026-12-04',-19.9),tx('2026-12-05',-19.9),tx('2026-12-06',-19.9),tx('2026-12-07',-19.9),tx('2026-12-08',-19.9)]),'biggest'),undefined);
});
test('callouts are capped at 3',()=>{
  const c=build(hist(100,300,[tx('2026-12-02',-50),tx('2026-12-03',-300,'tag-5'),tx('2026-11-03',-50,'tag-5'),tx('2026-10-03',-50,'tag-5')]));
  assert.ok(c.callouts.length<=3);
});
test('dailyCategorySpend groups per day and applies spend rules',()=>{
  const {byDate,colours}=dailyCategorySpend({transactions:[tx('2026-12-01',-10),tx('2026-12-01',-5,'tag-5'),tx('2026-12-01',2),tx('2026-12-02',-9,'tag-2',{transferId:'x'}),tx('2026-11-01',-1),tx('2026-09-01',-1)],tags,dashboardTagIds:ids,months:['2026-12','2026-11']});
  assert.deepEqual([...byDate.keys()].sort(),['2026-11-01','2026-12-01']);
  assert.equal(byDate.get('2026-12-01').get('Groceries'),800n);
  assert.equal(byDate.get('2026-12-01').get('Eating out'),500n);
  assert.equal(colours.get('Groceries'),'#ceda4a');
});
test('spendingBetween agrees with spendingForMonth over a whole month',()=>{
  const t=[tx('2026-12-01',-10),tx('2026-12-31',-5),tx('2026-12-31',1),tx('2027-01-01',-50),tx('2026-11-30',-50)];
  const a=spendingBetween({transactions:t,tags,dashboardTagIds:ids,startDate:'2026-12-01',endDate:'2026-12-31'});
  const b=spendingForMonth({transactions:t,tags,dashboardTagIds:ids,month:'2026-12'});
  assert.equal(a.totalMinor,b.totalMinor);assert.equal(a.totalMinor,1400n);assert.deepEqual(a.categories,b.categories);
});
test('spendingForMonth total equals the chart final cumulative value',()=>{
  const t=[tx('2026-11-03',-12.34),tx('2026-11-03',3,'tag-2'),tx('2026-11-04',-40,'tag-5'),tx('2026-11-05',-9,'tag-2',{transferId:'z'}),
    tx('2026-11-06',-9,'tag-2',{excludeFromReports:true}),tx('2026-11-07',200,'tag-0'),tx('2026-11-08',-4,'uncategorised')];
  for(const [month,today] of [['2026-11','2026-12-10'],['2026-12','2026-12-10']]){
    const c=build(t,month,today);
    const m=spendingForMonth({transactions:t,tags,dashboardTagIds:ids,month});
    assert.equal(c.totalMinor,m.totalMinor);
    assert.equal(c.days.at(-1).cumMinor ?? c.totalMinor,m.totalMinor);
    assert.deepEqual(c.categories.map(x=>[x.name,x.minor]),m.categories.map(x=>[x.name,x.minor]));
  }
});
