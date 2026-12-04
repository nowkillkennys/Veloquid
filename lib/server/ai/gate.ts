import {forOwner} from '../db';
import {HttpError} from '../http';
import {loadPreferences} from '../preference-storage';
/** The server's AI connection switch (set by compose.ai.yml / scripts/ai-deployment.mjs); same source as snapshot.ai.enabled. */
export const aiConfigured=()=>process.env.VELOQUID_AI_ENABLED==='true';
export type AiDecision='ok'|'unconfigured'|'off';
/** Pure rule: AI runs only when the server connection is enabled AND the owner's automaticAi preference is not false (absent = on). */
export function decideAi(configured:boolean,automaticAi:unknown):AiDecision{
 if(!configured)return 'unconfigured';
 return automaticAi===false?'off':'ok';
}
/** The owner's saved preference, read fresh on every call so turning the switch off takes effect on the very next request. */
export async function readAutomaticAi(owner:string):Promise<boolean>{
 const stored=await forOwner(owner,c=>loadPreferences(c,owner));
 return stored?.data.automaticAi!==false;
}
export async function aiDecision(owner:string):Promise<AiDecision>{
 if(!aiConfigured())return 'unconfigured';
 return decideAi(true,await readAutomaticAi(owner));
}
/** Every automatic AI endpoint calls this first. */
export async function requireAi(owner:string){
 const decision=await aiDecision(owner);
 if(decision==='unconfigured')throw new HttpError(503,'AI is not configured');
 if(decision==='off')throw new HttpError(403,'Automatic AI is off');
}
export const aiAllowed=async(owner:string)=>(await aiDecision(owner))==='ok';
