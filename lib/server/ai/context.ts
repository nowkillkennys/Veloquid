import {forOwner} from '../db';
import {readAccountsWithin} from '../accounts';
import {loadLedger,type Transaction} from '../ledger-storage';
import {loadPlanner} from '../planner-storage';
import {loadBudgets} from '../budget-storage';
import {loadTags} from '../tags';
import {loadPreferences} from '../preference-storage';
import {formatPence,type AccountView} from '@/lib/domain/accounts';
import {BUILTIN_TAGS,categoryOf,spendingForMonth,tagMap} from '@/lib/home/spending';
import {detectRecurring} from '@/lib/home/recurring';
import {nextPayday,upcomingBills} from '@/lib/home/bills';
import {effectivePayday} from '@/lib/bills/payday';
import {budgetProgress,budgetWindow} from '@/lib/budgets/model';
import {AI_PAYLOAD_CAP_BYTES} from './generate';
const DAY=86400000;
const addDays=(date:string,n:number)=>new Date(Date.parse(date+'T12:00:00Z')+n*DAY).toISOString().slice(0,10);
const prevMonth=(m:string)=>{const [y,mo]=m.split('-').map(Number);return mo===1?`${y-1}-12`:`${y}-${String(mo-1).padStart(2,'0')}`;};
export interface ContextInput{accounts:AccountView[];transactions:Transaction[];events:{id:string;name:string;amountMinor:string;date:string;account:string|null;paid:boolean;frequency?:string;interval?:number;seriesId?:string|null}[];budgets:{budgets:{id:string;name:string;limitMinor:string;tagIds:string[];color:string}[];duration:string;start:string};customTags:{id:string;name:string;color?:string}[];payday?:{mode:'auto'|'manual';next:string;frequency:'weekly'|'fourweekly'|'monthly'|'lastworkingday'}|null;profile?:string|null}
const bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value),'utf8');
/** Pure: what the model may see, built only from the owner's saved records (accounts have no stored sort code or account number, so none can appear).
 * Bounded by `cap` UTF-8 bytes; trimming is deterministic: oldest transactions first, then budgets, then rates, then bills. */
/** Room kept free for the question, route list and wrapper that are added around the context before sending. */
export const CONTEXT_CAP_BYTES=AI_PAYLOAD_CAP_BYTES-2048;
export function composeContext(input:ContextInput,now:Date,cap=CONTEXT_CAP_BYTES){
 const today=now.toISOString().slice(0,10),month=today.slice(0,7),tags=tagMap(input.customTags);
 const all=[...BUILTIN_TAGS,...input.customTags].map(t=>t.id);
 const names=new Map(input.accounts.map(a=>[a.id,a.name]));
 const spend=(m:string)=>{const s=spendingForMonth({transactions:input.transactions,tags,dashboardTagIds:all,month:m});return {month:m,total:formatPence(s.totalMinor),categories:s.categories.slice(0,12).map(c=>({name:c.name,amount:formatPence(c.minor)}))};};
 const recurring=detectRecurring(input.transactions,input.events.map(e=>e.name));
 const payday=effectivePayday(nextPayday({today,events:input.events,recurring}),input.payday??null,today);
 const window=budgetWindow(input.budgets.duration,input.budgets.start,today);
 const data={
  today,currency:'GBP',
  userNotesUntrusted:input.profile?input.profile.slice(0,2000):null,
  accounts:input.accounts.slice(0,20).map(a=>({name:a.name,provider:a.provider,type:a.displayType??a.kind,balance:formatPence(a.signedMinor),includedInTotals:a.included!==false,limit:a.limitMinor?formatPence(a.limitMinor):null,monthlyPayment:a.paymentMinor?formatPence(a.paymentMinor):null,paymentDue:a.due??null,rates:(a.rates??[]).map(r=>({kind:r.kind,annualRatePercent:r.annualRateBps===undefined?null:r.annualRateBps/100,promoRatePercent:r.promoRateBps===undefined?null:r.promoRateBps/100,promoEndsOn:r.promoEndsOn??null,feePercent:r.feeBps===undefined?null:r.feeBps/100,label:r.label??null}))})),
  spending:{thisMonth:spend(month),lastMonth:spend(prevMonth(month))},
  payday:payday?{date:payday.date,name:payday.name}:null,
  upcomingBills:upcomingBills(input.events as never,today,10).map(e=>({name:e.name.slice(0,60),date:e.date,amount:formatPence(e.amountMinor),account:e.account?names.get(e.account)??null:null})),
  budgets:{period:window,items:input.budgets.budgets.slice(0,20).map(b=>{const p=budgetProgress(b,input.transactions as never,tags,window);return {name:b.name,limit:formatPence(b.limitMinor),spent:formatPence(p.spentMinor),remaining:formatPence(p.remainingMinor),over:p.over};})},
  recentTransactions:input.transactions.filter(t=>t.date>=addDays(today,-60)&&t.date<=today&&!t.transferId)
   .sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id)).slice(0,200)
   .map(t=>({date:t.date,description:t.name.slice(0,80),amount:formatPence(t.amountMinor),tag:categoryOf(t as never,tags)})),
 };
 while(bytes(data)>cap&&data.recentTransactions.length)data.recentTransactions.length=Math.max(0,data.recentTransactions.length-Math.max(1,Math.ceil(data.recentTransactions.length/10)));
 if(bytes(data)>cap)data.budgets.items.length=0;
 if(bytes(data)>cap)for(const a of data.accounts)a.rates=[];
 if(bytes(data)>cap)data.upcomingBills.length=0;
 return data;
}
export type AiContext=ReturnType<typeof composeContext>;
/** Loads the owner's own saved records (never anything the browser sent) under the account-then-planning lock order. */
export async function buildAiContext(owner:string,now=new Date()):Promise<AiContext>{
 return forOwner(owner,async c=>{
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['accounts:'+owner]);
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['planning:'+owner]);
  const [accounts,ledger,planner,budgets,tags,prefs]=[await readAccountsWithin(c,owner),await loadLedger(c,owner),await loadPlanner(c,owner),await loadBudgets(c,owner),await loadTags(c,owner),await loadPreferences(c,owner)];
  return composeContext({accounts,transactions:ledger.transactions,events:planner.events,budgets,customTags:tags.tags,payday:prefs?.data.payday??null,profile:prefs?.data.moneyProfile?.notes??null},now);
 });
}
