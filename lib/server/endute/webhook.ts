import {forOwner} from '../db';
import {enduteOwner,readWebhookSecret} from './configuration';
import {verifyWebhookSignature} from './signature';
let loggedVariant=false;
import {webhookEnvelope} from './schemas';
import {claimWebhookEvent,enqueueJob,endutePresent,saveVerifyCode} from './storage';
import {runEnduteWorker} from './worker';
export type WebhookOutcome={status:200;body:{ok:true;duplicate?:boolean;ignored?:boolean}}|{status:401|404|400|413|500|503;body:null};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
/** Verifies, dedupes and PERSISTS a job before answering 2xx. Payloads carry no financial data and only trigger a normal
 * authenticated refresh. Never touches sessions. */
export async function handleEnduteWebhook(input:{raw:string;timestamp:string|null;signature:string|null;nowMs?:number;secret?:string|null;kick?:boolean;id?:string|null}):Promise<WebhookOutcome>{
 const owner=enduteOwner(),secret=input.secret===undefined?await readWebhookSecret():input.secret;
 if(!owner||!secret)return {status:404,body:null};
 if(Buffer.byteLength(input.raw)>65536)return {status:413,body:null};
 const sig=verifyWebhookSignature({secret,timestamp:input.timestamp,signature:input.signature,rawBody:input.raw,id:input.id??null,nowMs:input.nowMs});if(!sig.ok){const h=input.signature??'';console.warn('[endute-webhook] rejected:',sig.reason,JSON.stringify({timestamp:input.timestamp?(/^\d+$/.test(input.timestamp)?'digits:'+input.timestamp.length:'other'):'missing',signatureParts:h?h.split(/[\s,]+/).map(x=>x.split('=')[0]+'='+(x.includes('=')?x.split('=').slice(1).join('=').length:0)):'missing'}));return {status:401,body:null};}
 if(!loggedVariant){loggedVariant=true;console.info('[endute-webhook] signature key variant:',sig.variant,sig.payload??'ts.body');}
 let envelope;try{envelope=webhookEnvelope.parse(JSON.parse(input.raw));}catch{return {status:400,body:null};}
 const data=envelope.data,accountId=typeof data.account_id==='string'&&uuid.test(data.account_id)?data.account_id.toLowerCase():null;
 try{
  const result=await forOwner(owner,async c=>{
   if(!await endutePresent(c))return 'unavailable' as const;
   const fresh=await claimWebhookEvent(c,owner,envelope.id,envelope.type);if(!fresh)return 'duplicate' as const;
   switch(envelope.type){
    case 'webhook.verify':{const code=[data.code,data.verification_code,data.verify_code].find(v=>typeof v==='string'&&/^[A-Za-z0-9]{4,16}$/.test(v as string)) as string|undefined;if(code)await saveVerifyCode(c,owner,code);return 'ok' as const;}
    case 'webhook.test':return 'ok' as const;
    case 'connection.status.changed':await enqueueJob(c,owner,envelope.id,'status',{accountIds:[]});return 'queued' as const;
    case 'account.transactions.available':case 'account.balance.updated':await enqueueJob(c,owner,envelope.id,'refresh',{accountIds:accountId?[accountId]:[]});return 'queued' as const;
    default:return 'ignored' as const; // includes account.pending_transactions.available (pending is not imported)
   }
  });
  if(result==='unavailable')return {status:503,body:null};
  if(result==='duplicate')return {status:200,body:{ok:true,duplicate:true}};
  if(result==='queued'&&input.kick!==false)void runEnduteWorker(owner).catch(()=>{});
  return {status:200,body:{ok:true,...(result==='ignored'?{ignored:true}:{})}};
 }catch{return {status:500,body:null};}
}
