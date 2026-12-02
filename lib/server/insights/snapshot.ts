import {forOwner} from '../db';
import {readAccountsWithin} from '../accounts';
import {loadLedger,type Transaction} from '../ledger-storage';
import {loadPlanner} from '../planner-storage';
import {fingerprint} from '../encryption';
import {HttpError} from '../http';
import {month,type InsightSnapshot} from '@/lib/insights/contracts';
import type {AccountView} from '@/lib/domain/accounts';
export const aiModel='gemini-3.5-flash-lite';
export function buildSnapshot(accounts:AccountView[],ledger:{version:number;transactions:Transaction[]},period:string,owner:string,now=new Date(),planner?:{version:number;events:{amountMinor:string;paid:boolean;date:string;id:string}[]}):InsightSnapshot{
  const parsed=month.safeParse(period),today=now.toISOString().slice(0,10);
  if(!parsed.success||period>today.slice(0,7))throw new HttpError(400,'Choose a current or completed calendar month');
  if(accounts.length>20||ledger.transactions.length>1000)throw new HttpError(422,'Insights support up to 20 accounts and 1,000 saved transactions; no records were omitted.');
  const rows=ledger.transactions.filter(t=>t.date.startsWith(period)&&t.date<=today&&!t.transferId&&!t.excludeFromReports);
  const outgoing=rows.filter(t=>BigInt(t.amountMinor)<0n),incoming=rows.filter(t=>BigInt(t.amountMinor)>0n);
  const out=-outgoing.reduce((n,t)=>n+BigInt(t.amountMinor),0n),inc=incoming.reduce((n,t)=>n+BigInt(t.amountMinor),0n);
  const views=accounts.map(a=>({id:a.id,name:a.name,kind:a.kind,version:a.version,balanceMinor:a.balanceMinor,signedMinor:a.signedMinor,paymentMinor:a.paymentMinor??null,limitMinor:a.limitMinor??null,due:a.due??null}));
  const debt=accounts.filter(a=>['credit_card','catalogue'].includes(a.kind)&&BigInt(a.balanceMinor)>0n);
  const upcoming=planner?.events.filter(e=>!e.paid&&e.date>=today&&BigInt(e.amountMinor)<0n)??[];
  const facts=[{id:'spending',label:'Recorded outgoing, excluding transfers',amountMinor:out.toString(),count:outgoing.length},{id:'money-in',label:'Recorded money in (may include refunds)',amountMinor:inc.toString(),count:incoming.length},{id:'net',label:'Recorded money in minus outgoing',amountMinor:(inc-out).toString(),count:rows.length},{id:'debt',label:'Recorded card and catalogue debt',amountMinor:debt.reduce((n,a)=>n+BigInt(a.balanceMinor),0n).toString(),count:debt.length}];
  if(upcoming.length)facts.push({id:'planned',label:'Unpaid future planned outgoings (all recorded future dates)',amountMinor:(-upcoming.reduce((n,e)=>n+BigInt(e.amountMinor),0n)).toString(),count:upcoming.length});
  return {snapshotId:fingerprint({purpose:'insights-v1',owner,period,today,accounts:views,ledgerVersion:ledger.version,plannerVersion:planner?.version??0}),observedAt:now.toISOString(),period,accounts:views,facts,evidenceRows:rows.map(t=>({id:t.id,name:t.name,date:t.date,amountMinor:t.amountMinor})),missingInputs:debt.length?['Confirm each debt’s rates, payment assumptions and any reconciled mixed or promotional balance split.']:[],ai:{enabled:process.env.VELOQUID_AI_ENABLED==='true',provider:'Google Gemini',model:aiModel}};
}
export async function readInsightSnapshot(owner:string,period:string){
  return forOwner(owner,async c=>{
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['accounts:'+owner]);
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['planning:'+owner]);
    return buildSnapshot(await readAccountsWithin(c,owner),await loadLedger(c,owner),period,owner,new Date(),await loadPlanner(c,owner));
  });
}
