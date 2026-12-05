import {forOwner} from '../db';
import {notifyAfterRefresh} from '../push/events';
import {enduteOwner} from './configuration';
import {dueJobs,endutePresent,finishJob,loadWorkspace} from './storage';
import {refreshEndute,refreshSnapshot,stampPoll} from './sync';
export const POLL_EVERY_MS=2*3600_000;
/** Processes durable webhook jobs (done only after a successful refresh; bounded retries with backoff) and, when due,
 * the 2-hour safety-net poll. Background work: never touches sessions. */
export async function runEnduteWorker(owner:string,at=Date.now()){
 if(enduteOwner()!==owner)return {jobs:0,polled:false};
 if(!await forOwner(owner,c=>endutePresent(c)))return {jobs:0,polled:false};
 const jobs=await forOwner(owner,c=>dueJobs(c,owner));let imported=false;
 for(const job of jobs){
  let ok=false;
  try{
   if(job.kind==='status'){await refreshSnapshot(owner);ok=true;}
   else{const r=await refreshEndute(owner,{trigger:'webhook',accountIds:job.payload.accountIds});ok=true;if('updated' in r&&r.updated&&r.imported>0)imported=true;}
  }catch{ok=false;}
  await forOwner(owner,c=>finishJob(c,owner,job.id,ok,job.attempts)).catch(()=>{});
 }
 const polled=await pollIfDue(owner,at);if(polled.imported)imported=true;
 if(imported)await notifyAfterRefresh(owner).catch(()=>{});
 return {jobs:jobs.length,polled:polled.ran};
}
export async function pollIfDue(owner:string,at=Date.now()){
 const ws=await forOwner(owner,c=>loadWorkspace(c,owner));
 if(!pollDue(ws.data,at))return {ran:false,imported:false};
 await stampPoll(owner).catch(()=>{});
 try{const r=await refreshEndute(owner,{trigger:'poll'});return {ran:true,imported:'updated' in r&&r.updated&&r.imported>0};}catch{return {ran:true,imported:false};}
}
/** Poll pause conditions: nothing linked, disconnected, auto-refresh off, workspace paused (lapsed/invalid key) or not due yet. */
export function pollDue(ws:{phase:string;mappings:unknown[];settings:{autoRefresh:boolean};pause:string|null;lastPollAt:string|null},at=Date.now()){
 if(ws.phase!=='active'||!ws.mappings.length||!ws.settings.autoRefresh||ws.pause)return false;
 return !ws.lastPollAt||Date.parse(ws.lastPollAt)<=at-POLL_EVERY_MS;
}
