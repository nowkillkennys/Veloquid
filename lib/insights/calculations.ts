import {debtInput,portfolioInput,savingsInput,assumptions,type ScenarioResult} from './contracts';
import {compareMixedDebt,simulateCards} from './mixed-rates';
const interest=(balance:bigint,bps:number)=>(balance*BigInt(bps)+60000n)/120000n;
function end(start:string,months:number){
  const [y,m]=start.split('-').map(Number),n=y*12+m-1+Math.max(0,months-1),year=Math.floor(n/12);
  if(year>9999)throw new Error('Scenario exceeds supported calendar');
  return `${year}-${String(n%12+1).padStart(2,'0')}`;
}
function result(status:ScenarioResult['status'],months:number|null,start:string,total:bigint,paid:bigint):ScenarioResult{
  return {status,months,endMonth:months===null?null:end(start,months),interestMinor:total.toString(),paidMinor:paid.toString(),assumptions};
}
function payoff(balance:bigint,bps:number,payment:bigint,start:string){
  let total=0n,paid=0n;
  if(!balance)return result('paid',0,start,total,paid);
  for(let m=1;m<=600;m++){
    const charge=interest(balance,bps);total+=charge;
    if(payment<=charge)return result('non_amortising',null,start,total,paid);
    const due=balance+charge,p=payment<due?payment:due;
    paid+=p;balance=due-p;
    if(!balance)return result('paid',m,start,total,paid);
  }
  return result('horizon_exceeded',null,start,total,paid);
}
export function compareDebt(input:unknown){
  const data=debtInput.parse(input),balance=BigInt(data.balanceMinor),p=BigInt(data.paymentMinor);
  if(data.components)return compareMixedDebt({balanceMinor:data.balanceMinor,paymentMinor:data.paymentMinor,startMonth:data.startMonth,components:data.components});
  return {baseline:payoff(balance,data.annualRateBps,p,data.startMonth),extra25:payoff(balance,data.annualRateBps,p+2500n,data.startMonth),extra50:payoff(balance,data.annualRateBps,p+5000n,data.startMonth)};
}
export function comparePortfolio(input:unknown){
  const data=portfolioInput.parse(input),budget=BigInt(data.totalPaymentMinor);
  if(data.debts.some(d=>d.components))return {avalanche:simulateCards(data.debts,data.totalPaymentMinor,data.startMonth,'avalanche'),snowball:simulateCards(data.debts,data.totalPaymentMinor,data.startMonth,'snowball')};
  if(new Set(data.debts.map(d=>d.id)).size!==data.debts.length)throw new Error('Duplicate debt');
  if(data.debts.reduce((n,d)=>n+BigInt(d.paymentMinor),0n)>budget)throw new Error('Budget below payment floors');
  function simulate(strategy:'avalanche'|'snowball'){
    const debts=data.debts.map(d=>({...d,balance:BigInt(d.balanceMinor)})).sort((a,b)=>a.id.localeCompare(b.id));
    let total=0n,paid=0n;
    if(debts.every(d=>!d.balance))return result('paid',0,data.startMonth,total,paid);
    if(budget===0n)return result('non_amortising',null,data.startMonth,total,paid);
    for(let m=1;m<=600;m++){
      let remaining=budget;
      for(const d of debts){const fee=interest(d.balance,d.annualRateBps);total+=fee;d.balance+=fee;}
      for(const d of debts){const p=BigInt(d.paymentMinor)<d.balance?BigInt(d.paymentMinor):d.balance;d.balance-=p;remaining-=p;paid+=p;}
      const order=debts.filter(d=>d.balance>0n).sort((a,b)=>strategy==='avalanche'?(b.annualRateBps-a.annualRateBps||a.id.localeCompare(b.id)):(a.balance<b.balance?-1:a.balance>b.balance?1:a.id.localeCompare(b.id)));
      for(const d of order){const p=remaining<d.balance?remaining:d.balance;d.balance-=p;remaining-=p;paid+=p;}
      const after=debts.reduce((n,d)=>n+d.balance,0n);
      if(!after)return result('paid',m,data.startMonth,total,paid);
      // Aggregate growth in one month is not proof of permanent failure:
      // paying off a small expensive balance may reduce later interest.
    }
    return result('horizon_exceeded',null,data.startMonth,total,paid);
  }
  return {avalanche:simulate('avalanche'),snowball:simulate('snowball')};
}
export function planSavings(input:unknown){
  const data=savingsInput.parse(input),remaining=BigInt(data.targetMinor)-BigInt(data.availableMinor),p=BigInt(data.contributionMinor);
  const months=remaining<=0n?0:p===0n?null:Number((remaining+p-1n)/p);
  const status=months===null?'unreachable':months>600?'horizon_exceeded':'paid';
  return {...result(status,status==='paid'?months:null,data.startMonth,0n,remaining>0n?remaining:0n),assumptions:['Contribution-only projection: no interest, withdrawals, tax or fees. Contributions start in the selected month.']};
}
