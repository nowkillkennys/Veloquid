import {createHash,timingSafeEqual} from 'node:crypto';
import {forOwner} from '../db';
import {monzoConfiguration} from './configuration';
import {listMonzoStates,monzoSchemaReady} from './storage';
import {refreshCombined} from './combined';
// Monzo webhooks are unsigned, so a delivery is only a hint: the secret URL
// path must match, nothing from the payload is stored, and the only effect is
// a normal authenticated refresh of the matching connection (respecting its
// auto-sync setting, pause states and the 30-second minimum).
const digest=(v:string)=>createHash('sha256').update(v).digest();
export function webhookSecretMatches(candidate:string){
 const secret=process.env.VELOQUID_MONZO_WEBHOOK_SECRET||'';
 if(secret.length<32||!/^[A-Za-z0-9_-]{32,128}$/.test(candidate))return false;
 return timingSafeEqual(digest(candidate),digest(secret));
}
export async function handleMonzoWebhook(body:unknown){
 if(!body||typeof body!=='object'||Array.isArray(body))return {ignored:true};
 const event=body as {type?:unknown;data?:{account_id?:unknown}};
 if(event.type!=='transaction.created'&&event.type!=='transaction.updated')return {ignored:true};
 const accountId=event.data?.account_id;if(typeof accountId!=='string'||!/^acc_[A-Za-z0-9_]{1,124}$/.test(accountId))return {ignored:true};
 const owner=(await monzoConfiguration()).ownerId;
 const ids=await forOwner(owner,async c=>{if(!await monzoSchemaReady(c))return [];return (await listMonzoStates(c,owner,'connection')).filter(r=>r.data.phase==='connected'&&r.data.sync?.enabled&&r.data.choices.some(ch=>ch.providerId===accountId&&r.data.sync!.choiceIds.includes(ch.choiceId))).map(r=>r.id);});
 for(const id of ids){try{await refreshCombined(owner,'monzo-webhook:'+id,id,true,false,true);}catch{/* refresh records its own error state */}}
 return {refreshed:ids.length};
}
