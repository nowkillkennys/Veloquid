import {randomUUID} from 'node:crypto';
import {forOwner} from '../db';
import {HttpError} from '../http';
/** Attempts per owner per UTC day, shared by the consent-gated explain flow and the automatic features (kept at 10 = migration013 CHECK; raising it needs a reviewed migration). */
export const AI_DAILY_LIMIT=10;
export async function reserveAiAttempt(owner:string){
 const lease=randomUUID();
 // 23514 (CHECK attempts<=10) is treated as "allowance used" as a defensive fallback.
 const accepted=await forOwner(owner,async c=>{
 await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['ai:'+owner]);
 if((await c.query('SELECT 1 FROM ai_usage WHERE user_id=$1 AND lease_until>now()',[owner])).rows.length)return false;
 return (await c.query(`INSERT INTO ai_usage(user_id,day,attempts,lease,lease_until) VALUES($1,(now() AT TIME ZONE 'UTC')::date,1,$2,now()+interval '35 seconds') ON CONFLICT(user_id,day) DO UPDATE SET attempts=ai_usage.attempts+1,lease=excluded.lease,lease_until=excluded.lease_until WHERE ai_usage.attempts<$3 AND (ai_usage.lease_until IS NULL OR ai_usage.lease_until<now()) RETURNING attempts`,[owner,lease,AI_DAILY_LIMIT])).rows.length===1;}).catch(error=>{if((error as {code?:string})?.code==='23514')return false;throw error;});
 if(!accepted)throw new HttpError(429,`AI request already running or the ${AI_DAILY_LIMIT}-request daily allowance is used. Local calculations remain available.`);
 return ()=>forOwner(owner,async c=>{await c.query('UPDATE ai_usage SET lease=NULL,lease_until=NULL WHERE user_id=$1 AND lease=$2',[owner,lease]);});
}
