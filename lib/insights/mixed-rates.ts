import {z} from 'zod';
import {minor,month,rate,componentsSchema,type ScenarioResult,type PromotionResult} from './contracts';
const cardSchema=z.object({id:z.string().min(1).max(80),balanceMinor:minor,annualRateBps:rate,paymentMinor:minor,components:componentsSchema.optional()}).strict();
type Card=z.infer<typeof cardSchema>;
type Component=z.infer<typeof componentsSchema>[number];
export const mixedAssumptions=['Estimate: split-rate balances use their confirmed annual rate / 365 or 366 days; daily amounts accrue without intra-month compounding and are rounded half-up per split at month end. Any simple-rate accounts retain the APR/12 monthly estimate.','Promotional rates apply through the entered expiry date, then the confirmed standard rate applies. Payments occur at month end, highest current rate first; equal rates within a card use your checked priority order.','Fixed on-time payments, no new spending, future fees, missed-payment penalties, instalment/PayDown plans or interest-free grace periods. A lender may use different statement dates or allocation exceptions.'];
function periodAt(start:string,offset:number){const [y,m]=start.split('-').map(Number),index=y*12+m-1+offset,year=Math.floor(index/12),number=index%12+1;if(year>9999)throw Error('Scenario exceeds supported calendar');const days=new Date(Date.UTC(year,number,0)).getUTCDate(),leap=year%4===0&&(year%100!==0||year%400===0);return {text:`${year}-${String(number).padStart(2,'0')}`,year,days,yearDays:leap?366:365};}
export function validateComponents(balance:string,components:Component[]){
 if(new Set(components.map(c=>c.id)).size!==components.length||new Set(components.map(c=>c.priority)).size!==components.length)throw Error('Use unique balance IDs and payment priorities.');
 if(components.reduce((sum,c)=>sum+BigInt(c.balanceMinor),0n)!==BigInt(balance))throw Error('Split balances must add up to the recorded account balance.');
}
export function simulateCards(input:unknown,budgetText:string,start:string,strategy:'avalanche'|'snowball'):ScenarioResult{
 const cards=z.array(cardSchema).min(1).max(20).parse(input);month.parse(start);
 if(!/^(0|[1-9]\d{0,10})$/.test(budgetText)||BigInt(budgetText)>10000004999n)throw Error('Invalid payment budget');
 const budget=BigInt(budgetText);
 if(new Set(cards.map(c=>c.id)).size!==cards.length||cards.reduce((n,c)=>n+BigInt(c.paymentMinor),0n)>budget)throw Error('Duplicate account or budget below payment floors');
 const runtime=cards.map((card,index)=>{
  if(card.components)validateComponents(card.balanceMinor,card.components);
  const components=card.components??[{id:'simple',kind:'purchase' as const,balanceMinor:card.balanceMinor,annualRateBps:card.annualRateBps,priority:1}];
  return {...card,ordinal:index+1,legacy:!card.components,buckets:components.map(b=>({...b,balance:BigInt(b.balanceMinor)}))};
 });
 let total=0n,paid=0n;const promotions:PromotionResult[]=[],seen=new Set<string>();
 const sum=(card:typeof runtime[number])=>card.buckets.reduce((n,b)=>n+b.balance,0n);
 const effective=(b:Component,date:string)=>b.promoEndsOn&&date<=b.promoEndsOn?b.promoRateBps!:b.annualRateBps;
 const done=(status:ScenarioResult['status'],months:number|null):ScenarioResult=>({status,months,endMonth:months===null?null:periodAt(start,Math.max(0,months-1)).text,interestMinor:total.toString(),paidMinor:paid.toString(),assumptions:mixedAssumptions,promotions});
 if(runtime.every(c=>sum(c)===0n))return done('paid',0);
 if(budget===0n)return done('non_amortising',null);
 for(let n=0;n<600;n++){
  const period=periodAt(start,n),last=period.text+'-'+String(period.days).padStart(2,'0');let remaining=budget;
  for(const card of runtime)for(const b of card.buckets){
   let charge:bigint;
   if(card.legacy)charge=(b.balance*BigInt(b.annualRateBps)+60000n)/120000n;
   else{
    const promoDays=!b.promoEndsOn?0:b.promoEndsOn<period.text+'-01'?0:b.promoEndsOn>=last?period.days:Number(b.promoEndsOn.slice(8));
    const weighted=BigInt(promoDays*(b.promoRateBps??0)+(period.days-promoDays)*b.annualRateBps),denominator=BigInt(10000*period.yearDays);
    charge=(b.balance*weighted+denominator/2n)/denominator;
   }
   b.balance+=charge;total+=charge;
  }
  function pay(card:typeof runtime[number],amount:bigint){let available=amount;
   const buckets=[...card.buckets].sort((a,b)=>effective(b,last)-effective(a,last)||a.priority-b.priority||a.id.localeCompare(b.id));
   for(const bucket of buckets){const value=available<bucket.balance?available:bucket.balance;bucket.balance-=value;available-=value;paid+=value;}
   return amount-available;
  }
  for(const card of runtime){const floor=BigInt(card.paymentMinor);remaining-=pay(card,floor);}
  if(strategy==='avalanche'){
   // After floors, the next pound follows the highest remaining split across
   // all cards. Clearing a high-rate split must not drain that card's 0% part.
   const buckets=runtime.flatMap(card=>card.buckets.filter(bucket=>bucket.balance>0n).map(bucket=>({card,bucket}))).sort((a,b)=>effective(b.bucket,last)-effective(a.bucket,last)||a.card.id.localeCompare(b.card.id)||a.bucket.priority-b.bucket.priority||a.bucket.id.localeCompare(b.bucket.id));
   for(const {bucket} of buckets){const value=remaining<bucket.balance?remaining:bucket.balance;bucket.balance-=value;remaining-=value;paid+=value;}
  }else{
   const order=runtime.filter(c=>sum(c)>0n).sort((a,b)=>{const x=sum(a),y=sum(b);return x<y?-1:x>y?1:a.id.localeCompare(b.id);});
   for(const card of order)remaining-=pay(card,remaining);
  }
  for(const card of runtime)for(const b of card.buckets)if(b.promoEndsOn&&b.promoEndsOn<=last){const id=`card-${card.ordinal}:${b.id}`;if(!seen.has(id)){seen.add(id);promotions.push({balanceRef:id,endsOn:b.promoEndsOn,measuredMonth:period.text,remainingAtMonthEndMinor:b.balance.toString(),revertsToBps:b.annualRateBps});}}
  if(runtime.every(c=>sum(c)===0n))return done('paid',n+1);
 }
 return done('horizon_exceeded',null);
}
export function compareMixedDebt(input:unknown){
 const data=z.object({balanceMinor:minor,paymentMinor:minor,startMonth:month,components:componentsSchema}).strict().parse(input);
 const {startMonth,components,...rest}=data;
 const run=(extra:bigint)=>simulateCards([{...rest,id:'card',annualRateBps:0,components}],(BigInt(data.paymentMinor)+extra).toString(),startMonth,'avalanche');
 // Extra goes to the budget, not the contractual floor.
 return {baseline:run(0n),extra25:run(2500n),extra50:run(5000n)};
}
