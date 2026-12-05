import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {open,seal} from '../encryption';
import {HttpError,uuid} from '../http';
import {emptyWorkspace,jobPayload,verifySchema,workspaceSchema,type JobPayload,type Workspace} from './types';
type Kind='workspace'|'verify';
const context=(owner:string,kind:Kind,version:number)=>`veloquid:endute:v1:${kind}:${owner}:${version}`;
async function ownerContext(c:PoolClient,owner:string){uuid(owner);if((await c.query("SELECT current_setting('app.user_id',true) AS owner")).rows[0]?.owner!==owner)throw new HttpError(409,'Endute workspace changed');}
export async function endutePresent(c:PoolClient){return (await c.query("SELECT to_regclass('public.endute_states') IS NOT NULL AND to_regclass('public.endute_jobs') IS NOT NULL AND to_regclass('public.endute_webhook_events') IS NOT NULL AS ready")).rows[0]?.ready===true;}
export async function enduteLock(c:PoolClient,owner:string){await ownerContext(c,owner);await c.query('SELECT pg_advisory_xact_lock(1848112704,hashtext($1))',[owner]);}
export async function loadWorkspace(c:PoolClient,owner:string):Promise<{version:number;data:Workspace}>{
 await ownerContext(c,owner);const row=(await c.query("SELECT payload,version FROM endute_states WHERE user_id=$1 AND kind='workspace'",[owner])).rows[0];
 if(!row)return {version:0,data:emptyWorkspace()};
 if(!Number.isSafeInteger(row.version)||row.version<1)throw new HttpError(409,'Invalid Endute state');
 return {version:row.version,data:workspaceSchema.parse(open(row.payload,context(owner,'workspace',row.version)))};
}
export async function saveWorkspace(c:PoolClient,owner:string,version:number,input:Workspace):Promise<number>{
 await enduteLock(c,owner);if(!Number.isSafeInteger(version)||version<0||version>=2147483647)throw new HttpError(409,'Invalid Endute version');
 const data=workspaceSchema.parse({...input,updatedAt:new Date().toISOString()}),next=version+1,payload=JSON.stringify(seal(data,context(owner,'workspace',next)));
 if(Buffer.byteLength(payload)>3000000)throw new HttpError(413,'Endute data capacity reached.');
 const result=version===0?await c.query("INSERT INTO endute_states(user_id,kind,payload,version) VALUES($1,'workspace',$2,1) ON CONFLICT DO NOTHING",[owner,payload]):await c.query("UPDATE endute_states SET payload=$2,version=$3 WHERE user_id=$1 AND kind='workspace' AND version=$4",[owner,payload,next,version]);
 if(result.rowCount!==1)throw new HttpError(409,'Endute connection changed. Reload.');return next;
}
// Latest webhook verification code (shown in Settings for the user to type into Endute's portal; valid for 1 hour).
export const VERIFY_TTL_MS=3600_000;
export async function saveVerifyCode(c:PoolClient,owner:string,code:string,now=new Date()){
 await enduteLock(c,owner);const row=(await c.query("SELECT version FROM endute_states WHERE user_id=$1 AND kind='verify'",[owner])).rows[0],next=(row?.version??0)+1;
 const payload=JSON.stringify(seal(verifySchema.parse({code,receivedAt:now.toISOString()}),context(owner,'verify',next)));
 await c.query("INSERT INTO endute_states(user_id,kind,payload,version) VALUES($1,'verify',$2,$3) ON CONFLICT(user_id,kind) DO UPDATE SET payload=excluded.payload,version=excluded.version",[owner,payload,next]);
}
export async function loadVerifyCode(c:PoolClient,owner:string,now=new Date()):Promise<{code:string;expiresAt:string}|null>{
 await ownerContext(c,owner);const row=(await c.query("SELECT payload,version FROM endute_states WHERE user_id=$1 AND kind='verify'",[owner])).rows[0];if(!row)return null;
 const v=verifySchema.parse(open(row.payload,context(owner,'verify',row.version))),expires=Date.parse(v.receivedAt)+VERIFY_TTL_MS;
 return expires>now.getTime()?{code:v.code,expiresAt:new Date(expires).toISOString()}:null;
}
/** Records a webhook envelope id; false when already seen (duplicate delivery). */
export async function claimWebhookEvent(c:PoolClient,owner:string,eventId:string,type:string){
 await ownerContext(c,owner);
 await c.query("DELETE FROM endute_webhook_events WHERE user_id=$1 AND received_at<now()-interval '14 days'",[owner]);
 await c.query("DELETE FROM endute_jobs WHERE user_id=$1 AND status IN ('done','failed') AND updated_at<now()-interval '14 days'",[owner]);
 return ((await c.query('INSERT INTO endute_webhook_events(user_id,event_id,event_type) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[owner,eventId.slice(0,200),type.slice(0,100)])).rowCount??0)===1;
}
export const MAX_JOB_ATTEMPTS=6;
export const backoffMs=(attempts:number)=>Math.min(60_000*2**Math.max(0,attempts-1),6*3600_000);
export async function enqueueJob(c:PoolClient,owner:string,eventId:string,kind:'refresh'|'status',payload:JobPayload){
 await ownerContext(c,owner);const id=randomUUID();
 await c.query("INSERT INTO endute_jobs(user_id,id,event_id,kind,payload) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id,event_id,kind) DO NOTHING",[owner,id,eventId.slice(0,200),kind,JSON.stringify(seal(jobPayload.parse(payload),`veloquid:endute:v1:job:${owner}:${id}:1`))]);
}
export interface Job {id:string;eventId:string;kind:'refresh'|'status';attempts:number;payload:JobPayload}
export async function dueJobs(c:PoolClient,owner:string,limit=10):Promise<Job[]>{
 await ownerContext(c,owner);
 // Claim: due queued jobs (or 'running' ones whose worker died > 10 minutes ago) become 'running' under SKIP LOCKED, so concurrent workers never take the same job.
 const rows=(await c.query("UPDATE endute_jobs SET status='running',updated_at=now() WHERE (user_id,id) IN (SELECT user_id,id FROM endute_jobs WHERE user_id=$1 AND ((status='queued' AND next_attempt_at<=now()) OR (status='running' AND updated_at<now()-interval '10 minutes')) ORDER BY next_attempt_at LIMIT $2 FOR UPDATE SKIP LOCKED) RETURNING id,event_id,kind,payload,attempts",[owner,limit])).rows,out:Job[]=[];
 for(const r of rows){try{out.push({id:r.id,eventId:r.event_id,kind:r.kind,attempts:r.attempts,payload:jobPayload.parse(open(r.payload,`veloquid:endute:v1:job:${owner}:${r.id}:1`))});}catch{await c.query("UPDATE endute_jobs SET status='failed',updated_at=now() WHERE user_id=$1 AND id=$2",[owner,r.id]);}}
 return out;
}
export async function finishJob(c:PoolClient,owner:string,id:string,ok:boolean,attempts:number){
 await ownerContext(c,owner);
 if(ok)await c.query("UPDATE endute_jobs SET status='done',updated_at=now() WHERE user_id=$1 AND id=$2",[owner,id]);
 else if(attempts+1>=MAX_JOB_ATTEMPTS)await c.query("UPDATE endute_jobs SET status='failed',attempts=attempts+1,updated_at=now() WHERE user_id=$1 AND id=$2",[owner,id]);
 else await c.query("UPDATE endute_jobs SET status='queued',attempts=attempts+1,next_attempt_at=now()+($3||' milliseconds')::interval,updated_at=now() WHERE user_id=$1 AND id=$2",[owner,id,String(backoffMs(attempts+1))]);
}
export async function jobSummary(c:PoolClient,owner:string){
 await ownerContext(c,owner);const rows=(await c.query("SELECT status,count(*)::int AS n FROM endute_jobs WHERE user_id=$1 GROUP BY status",[owner])).rows as {status:string;n:number}[];
 const count=(s:string)=>rows.find(r=>r.status===s)?.n??0;return {queued:count('queued'),failed:count('failed'),done:count('done')};
}
