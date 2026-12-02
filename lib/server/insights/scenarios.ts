import {timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {termSchema,month,minor,type InsightSnapshot} from '@/lib/insights/contracts';
import {compareDebt,comparePortfolio,planSavings} from '@/lib/insights/calculations';
import {validateComponents} from '@/lib/insights/mixed-rates';
import {fingerprint} from '../encryption';
import {HttpError} from '../http';
const checkedTerm=termSchema.extend({confirmation:z.string().max(4096)}).strict();
const common={snapshotId:z.string().min(1).max(128),period:month,startMonth:month};
export const scenarioSchema=z.discriminatedUnion('action',[
  z.object({action:z.literal('debt'),...common,terms:z.array(checkedTerm).length(1),paymentMinor:minor}).strict(),
  z.object({action:z.literal('portfolio'),...common,terms:z.array(checkedTerm.extend({paymentMinor:minor}).strict()).min(1).max(20),totalPaymentMinor:minor}).strict(),
  z.object({action:z.literal('savings'),...common,accountId:z.string().uuid(),targetMinor:minor,contributionMinor:minor}).strict(),
]);
function digest(owner:string,session:string,snapshot:string,term:unknown,issued:number){return fingerprint({purpose:'apr-confirmation-v1',owner,session,snapshot,term,issued});}
function owned(snapshot:InsightSnapshot,term:z.infer<typeof termSchema>){
  const account=snapshot.accounts.find(a=>a.id===term.accountId);
  if(!account||account.version!==term.version)throw new HttpError(409,'Account changed. Refresh insights and confirm the rate again.');
  if(!['credit_card','catalogue'].includes(account.kind)||BigInt(account.balanceMinor)<=0n)throw new HttpError(400,'Choose a card or catalogue account with an amount owed.');
  if(term.simpleBalance){if(term.rateType!=='purchase'||term.annualRateBps===undefined||term.components)throw new HttpError(400,'Confirm a purchase APR or enter a reconciled mixed-rate split.');}
  else {if(term.rateType!=='mixed'||!term.components||term.allocationConfirmed!==true||term.annualRateBps!==undefined)throw new HttpError(400,'Confirm the complete split and payment allocation.');try{validateComponents(account.balanceMinor,term.components);}catch{throw new HttpError(400,'Split balances must total the recorded balance and have unique priorities.');}}
  if(term.sourceDate){const date=new Date(term.sourceDate+'T12:00:00Z');if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==term.sourceDate||term.sourceDate>new Date().toISOString().slice(0,10))throw new HttpError(400,'Enter a valid source date, not in the future.');}
  return account;
}
export function confirmTerm(owner:string,session:string,snapshot:InsightSnapshot,input:unknown){
  const term=termSchema.parse(input);owned(snapshot,term);const issued=Date.now();
  return {confirmation:`${issued}.${digest(owner,session,snapshot.snapshotId,term,issued)}`,confirmedAt:new Date(issued).toISOString(),term};
}
function verify(owner:string,session:string,snapshot:InsightSnapshot,input:z.infer<typeof checkedTerm>){
  const {confirmation,...rest}=input,term=termSchema.parse(rest),account=owned(snapshot,term);
  const [raw,signature,...extra]=confirmation.split('.'),issued=Number(raw);
  if(extra.length||!/^\d{13}$/.test(raw)||!Number.isSafeInteger(issued)||issued>Date.now()||Date.now()-issued>30*60*1000||!signature||!/^[a-f0-9]{64}$/.test(signature)||!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(digest(owner,session,snapshot.snapshotId,term,issued),'hex')))throw new HttpError(400,'Confirm this exact APR and source again before calculating.');
  return account;
}
export function calculateScenarios(owner:string,session:string,snapshot:InsightSnapshot,input:unknown){
  const request=scenarioSchema.parse(input);
  if(request.snapshotId!==snapshot.snapshotId||request.period!==snapshot.period)throw new HttpError(409,'Saved records changed. Refresh insights and confirm again.');
  if(request.action==='savings'){
    const account=snapshot.accounts.find(a=>a.id===request.accountId&&a.kind==='savings');
    if(!account)throw new HttpError(400,'Choose an owned savings account.');
    return {kind:'savings' as const,results:{savings:planSavings({availableMinor:account.balanceMinor,targetMinor:request.targetMinor,contributionMinor:request.contributionMinor,startMonth:request.startMonth})}};
  }
  if(request.action==='debt'){
    const term=request.terms[0],account=verify(owner,session,snapshot,term);
    return {kind:'debt' as const,results:compareDebt({balanceMinor:account.balanceMinor,annualRateBps:term.annualRateBps??0,...(term.components?{components:term.components}:{}),paymentMinor:request.paymentMinor,startMonth:request.startMonth})};
  }
  const debts=request.terms.map(t=>{const {paymentMinor,...term}=t;const account=verify(owner,session,snapshot,term);return {id:account.id,balanceMinor:account.balanceMinor,annualRateBps:term.annualRateBps??0,...(term.components?{components:term.components}:{}),paymentMinor};});
  return {kind:'portfolio' as const,results:comparePortfolio({debts,totalPaymentMinor:request.totalPaymentMinor,startMonth:request.startMonth})};
}
