import {forOwner} from '../db';
import {enduteConfiguredFor,readWebhookSecret} from './configuration';
import {endutePresent,jobSummary,loadVerifyCode,loadWorkspace} from './storage';
import type {Workspace} from './types';
/** Safe projection for the browser: never keys, secrets, tokens or raw payloads. */
export function projectStatus(ws:Workspace,extra:{webhookSecret:boolean;verify:{code:string;expiresAt:string}|null;jobs:{queued:number;failed:number};lastEvent:{at:string;type:string}|null}){
 const map=new Map(ws.mappings.map(m=>[m.endAccountId,m]));
 return {
  phase:ws.phase,pause:ws.pause,settings:ws.settings,snapshotAt:ws.snapshotAt,hasReview:ws.combined!==null,lastRun:ws.lastRun,
  connections:ws.connections,
  accounts:ws.accounts.map(a=>{const m=map.get(a.id),s=m&&ws.syncs.find(x=>x.endAccountId===a.id);return {id:a.id,institution:a.institution,name:a.name,maskedIdentifier:a.maskedIdentifier,type:a.type,status:a.status,sandbox:a.sandbox,lastSyncedAt:a.lastSyncedAt,consentRenewalDue:a.consentRenewalDue,linkedAccountId:m?.accountId??null,sync:s?{lastSuccessAt:s.lastSuccessAt,incomplete:s.incomplete,balance:s.balance?{asOf:s.balance.asOf,rounded:s.balance.rounded}:null}:null};}),
  quarantineCount:ws.quarantine.length,flagCount:ws.flags.length,
  quarantine:ws.quarantine.slice(-50).map(q=>({key:q.key,endAccountId:q.endAccountId,reason:q.reason,date:q.date,description:q.description,amount:q.amount})),
  flags:ws.flags.slice(-50).map(f=>({ledgerId:f.ledgerId,reason:f.reason,date:f.date,description:f.description,amountMinor:f.amountMinor})),
  webhook:{secretConfigured:extra.webhookSecret,verifyCode:extra.verify,lastEventAt:extra.lastEvent?.at??null,lastEventType:extra.lastEvent?.type??null,jobs:extra.jobs},
 };
}
export async function enduteStatus(owner:string){
 const configured=enduteConfiguredFor(owner);
 if(!configured)return {configured:false,ready:false};
 const webhookSecret=Boolean(await readWebhookSecret());
 return forOwner(owner,async c=>{
  if(!await endutePresent(c))return {configured:true,ready:false};
  const ws=await loadWorkspace(c,owner),event=(await c.query('SELECT event_type,received_at FROM endute_webhook_events WHERE user_id=$1 ORDER BY received_at DESC LIMIT 1',[owner])).rows[0];
  return {configured:true,ready:true,...projectStatus(ws.data,{webhookSecret,verify:await loadVerifyCode(c,owner),jobs:await jobSummary(c,owner),lastEvent:event?{at:new Date(event.received_at).toISOString(),type:event.event_type}:null})};
 });
}
