import {createHash,timingSafeEqual} from 'node:crypto';
import {forOwner} from '../db';
import {monzoConfiguration} from './configuration';
import {listMonzoStates,loadMonzoState,monzoSchemaReady} from './storage';
import {appOrigin,HttpError} from '../http';
import {MonzoClient} from './client';
import {monzoLifecycle} from './oauth';
import {refreshCombined} from './combined';
import {notifyAfterRefresh} from '../push/events';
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
 // Push (when configured) compares the refreshed ledger with what it has already announced; failures never affect the refresh.
 if(ids.length)await notifyAfterRefresh(owner).catch(()=>{});
 return {refreshed:ids.length};
}
// Explicit signed-in action: ask Monzo to send transaction webhooks for each
// linked, auto-synced current account to this server's secret URL. Existing
// registrations for the same URL are left alone. The secret URL is never
// returned to the browser.
export async function registerMonzoWebhooks(owner:string,id:string){
 if((await monzoConfiguration()).ownerId!==owner)throw new HttpError(403,'Monzo belongs to another workspace');
 const secret=process.env.VELOQUID_MONZO_WEBHOOK_SECRET||'';if(!/^[A-Za-z0-9_-]{32,128}$/.test(secret))throw new HttpError(409,'Instant updates are not set up on this server.');
 const origin=appOrigin();if(origin.protocol!=='https:')throw new HttpError(409,'Instant updates need Veloquid’s public HTTPS address.');
 const target=origin.origin+'/api/monzo/webhook/'+secret;
 const accounts=await forOwner(owner,async c=>{const row=await loadMonzoState(c,owner,id,'connection');if(!row||row.data.phase!=='connected'||!row.data.sync)throw new HttpError(409,'Finish the Monzo import first.');const sync=row.data.sync;if(!sync.enabled)throw new HttpError(409,'Turn on automatic refresh first: instant updates only run while it is on, so nothing was registered with Monzo.');return [...new Set(row.data.choices.filter(ch=>ch.kind==='current'&&sync.choiceIds.includes(ch.choiceId)).map(ch=>ch.providerId))];});
 if(!accounts.length)throw new HttpError(409,'No linked Monzo current account to update.');
 const provider=new MonzoClient(monzoConfiguration);
 const result=await monzoLifecycle().access(owner,id,async(token,signal)=>{let added=0,existing=0;for(const account of accounts){if((await provider.webhooks(token,account,signal)).some(w=>w.url===target)){existing++;continue;}await provider.registerWebhook(token,account,target,signal);added++;}return {added,existing};});
 return {accounts:accounts.length,...result};
}
