import {z} from 'zod';
import {constants} from 'node:fs';
import {open} from 'node:fs/promises';
import {formatPence} from '@/lib/domain/accounts';
import type {InsightSnapshot,ScenarioResult} from '@/lib/insights/contracts';
import {HttpError} from '../http';
import {aiModel} from './snapshot';
export interface InsightOption {id:string;text:string;evidenceIds:string[];}
type Calculation={kind:string;results:Record<string,ScenarioResult>};
export function buildOptions(snapshot:InsightSnapshot,calculation:Calculation|null):InsightOption[]{
 const options:InsightOption[]=[];
 const promotional=calculation?.results.baseline?.promotions??calculation?.results.avalanche?.promotions??[];
 for(const [index,p] of promotional.filter(p=>BigInt(p.remainingAtMonthEndMinor)>0n).slice(0,2).entries())options.push({id:`promo-deadline-${index+1}`,text:`A confirmed promotion ${p.endsOn<snapshot.observedAt.slice(0,10)?'already ended on':'ends'} ${p.endsOn}. At the end of projected month ${p.measuredMonth}, the baseline leaves ${formatPence(p.remainingAtMonthEndMinor)} on that balance; the standard annual rate after expiry is ${(p.revertsToBps/100).toFixed(2)}%. ${p.endsOn<snapshot.observedAt.slice(0,10)?'The standard rate is already in effect; review the extra-payment scenarios.':'Review the extra-payment scenarios before the deadline.'} This is an estimate, not a new transfer offer.`,evidenceIds:['scenario:promotion']});
 const spending=snapshot.facts.find(f=>f.id==='spending');
 if(spending&&BigInt(spending.amountMinor)>0n)options.push({id:'spending-review',text:`Review ${formatPence(spending.amountMinor)} of recorded outgoing across ${spending.count} entries in ${snapshot.period}. Check which costs you could reduce; this total is not a guaranteed saving.`,evidenceIds:['spending']});
 if(spending&&BigInt(spending.amountMinor)>=10n)options.push({id:'spending-target-10',text:`As a scenario, a 10% lower target than the ${formatPence(spending.amountMinor)} recorded outgoing in ${snapshot.period} would mean ${formatPence(BigInt(spending.amountMinor)/10n)} less spending for a comparable month. Check essential bills and affordability first; these are not guaranteed savings.`,evidenceIds:['spending']});
 const planned=snapshot.facts.find(f=>f.id==='planned');
 if(planned)options.push({id:'planned-review',text:`Check ${planned.count} unpaid future planned outgoings totalling ${formatPence(planned.amountMinor)} across all recorded future dates. Review bills and memberships you still need; no cancellation or saving is assumed.`,evidenceIds:['planned']});
 const debt=snapshot.facts.find(f=>f.id==='debt');
 if(debt&&BigInt(debt.amountMinor)>0n&&!calculation)options.push({id:'confirm-apr',text:`You have ${formatPence(debt.amountMinor)} recorded card/catalogue debt. Confirm the rates, payment and any promotional balance split before comparing repayment scenarios.`,evidenceIds:['debt']});
 if(calculation?.kind==='debt'){
  const base=calculation.results.baseline;
  for(const [id,label] of [['extra25','£25'],['extra50','£50']]){
   const extra=calculation.results[id];
   if(base.status==='paid'&&extra.status==='paid')options.push({id,text:`If affordable, adding ${label} per month changes the estimate from ${base.months} to ${extra.months} months and reduces estimated interest by ${formatPence(BigInt(base.interestMinor)-BigInt(extra.interestMinor))}. This uses your confirmed rates and any entered promotions, fixed on-time payments, no future fees or new purchases.`,evidenceIds:[`scenario:${id}`]});
  }
  if(base.status!=='paid')options.push({id:'payment-review',text:'The baseline payment does not produce a payoff within the supported model. Check the rate, payment and balance; no payoff date is claimed.',evidenceIds:['scenario:baseline']});
 }
 if(calculation?.kind==='portfolio')for(const id of ['avalanche','snowball']){
  const r=calculation.results[id];
  if(r.status==='paid')options.push({id,text:`The ${id==='avalanche'?'highest-rate-first':'smallest-balance-first'} scenario takes ${r.months} months with ${formatPence(r.interestMinor)} estimated interest at your entered total budget and checked payment floors. This is not a lender quote.`,evidenceIds:[`scenario:${id}`]});
 }
 if(calculation?.kind==='savings'){
  const r=calculation.results.savings;
  options.push({id:'savings-plan',text:r.status==='paid'?`Your contribution-only savings target takes ${r.months} months, reaching the target in ${r.endMonth}. No interest, fees or withdrawals are included.`:'The savings target is not reached within this contribution model. Check the target and proposed contribution.',evidenceIds:['scenario:savings']});
 }
 return options.slice(0,8);
}
const recommendationSchema=z.object({recommendations:z.array(z.object({optionId:z.string().max(80)}).strict()).max(5)}).strict();
export function minimisedPayload(snapshot:InsightSnapshot,options:InsightOption[]){return {period:snapshot.period,observedAt:snapshot.observedAt,facts:snapshot.facts,options};}
export async function explainOptions(input:{enabled:boolean;consent:boolean;snapshot:InsightSnapshot;options:InsightOption[];signal?:AbortSignal},generate:(payload:ReturnType<typeof minimisedPayload>,signal:AbortSignal)=>Promise<unknown>){
 if(!input.enabled)throw new HttpError(503,'Gemini is disabled. Local calculations remain available.');
 if(input.consent!==true)throw new HttpError(400,'Confirm the displayed Google data summary before requesting AI.');
 const payload=minimisedPayload(input.snapshot,input.options);
 if(Buffer.byteLength(JSON.stringify(payload),'utf8')>8000)throw new HttpError(413,'The insights summary is too large for AI. Local calculations remain available.');
 const signal=input.signal?AbortSignal.any([input.signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000);
 const output=recommendationSchema.parse(await generate(payload,signal));
 const ids=output.recommendations.map(r=>r.optionId);
 if(new Set(ids).size!==ids.length||ids.some(id=>!input.options.some(o=>o.id===id)))throw new HttpError(502,'Gemini returned unsupported references. Use the local results.');
 return {provider:'Google Gemini',model:aiModel,observedAt:input.snapshot.observedAt,recommendations:ids.map(id=>input.options.find(o=>o.id===id)!)};
}
export async function googleGenerate(payload:ReturnType<typeof minimisedPayload>,signal:AbortSignal){
 const file=await open('/run/secrets/gemini_api_key',constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 let key:string;
 try{
  const info=await file.stat();
  if(!info.isFile()||info.uid!==process.getuid?.()||info.nlink!==1||(info.mode&0o077)||info.size<20||info.size>4096)throw new Error('Invalid credential file');
  const bytes=Buffer.alloc(4097),read=await file.read(bytes,0,bytes.length,0);key=bytes.subarray(0,read.bytesRead).toString('utf8');bytes.fill(0);
  if(!/^[\x21-\x7e]{20,4096}$/.test(key))throw new Error('Invalid credential');
 }finally{await file.close();}
 const [{generateText,Output},{createGoogle}]=await Promise.all([import('ai'),import('@ai-sdk/google')]);
 const google=createGoogle({apiKey:key});
 const {output}=await generateText({model:google(aiModel),maxRetries:0,maxOutputTokens:1000,abortSignal:signal,
  system:'Select and rank useful options from this trusted financial snapshot. Return only IDs of the supplied options. Do not invent facts, actions or references. No tools or account changes are available. A suggestion is a scenario, not guaranteed savings or a lender quote.',
  prompt:JSON.stringify(payload),output:Output.object({schema:recommendationSchema})});
 return output;
}
