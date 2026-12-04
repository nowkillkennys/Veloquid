import 'server-only';
import {constants} from 'node:fs';
import {open} from 'node:fs/promises';
import {EnduteError} from './client';
// Endute is opt-in: configured only when compose.endute.yml is applied. The personal API key (and optional webhook
// secret) are read from private secret files on demand. Never held in the environment, logged or returned.
export const KEY_FORMAT=/^edk_[A-Za-z0-9_-]{8}_[A-Za-z0-9_-]{43}$/;
export const WEBHOOK_SECRET_FORMAT=/^whsec_[A-Za-z0-9_+/=-]{16,200}$/;
const OWNER=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const enduteEnabled=()=>process.env.VELOQUID_ENDUTE_ENABLED==='true';
/** The workspace Endute is bound to (set by the deployment script from the private marker). */
export function enduteOwner():string|null{const v=process.env.VELOQUID_ENDUTE_OWNER_ID??'';return enduteEnabled()&&OWNER.test(v)?v.toLowerCase():null;}
export const enduteConfiguredFor=(owner:string)=>enduteOwner()===owner.toLowerCase();
async function readSecret(path:string,pattern:RegExp,max:number):Promise<string>{
 const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const info=await file.stat();
  if(!info.isFile()||info.uid!==process.getuid?.()||info.nlink!==1||(info.mode&0o077)||info.size<8||info.size>max)throw new Error('Invalid credential file');
  const bytes=Buffer.alloc(max+1),read=await file.read(bytes,0,bytes.length,0),value=bytes.subarray(0,read.bytesRead).toString('utf8').trim();bytes.fill(0);
  if(!pattern.test(value))throw new Error('Invalid credential');
  return value;
 }finally{await file.close();}
}
export async function readEnduteKey():Promise<string>{
 if(!enduteEnabled())throw new EnduteError('not_configured',503);
 try{return await readSecret('/run/secrets/endute_key',KEY_FORMAT,200);}catch{throw new EnduteError('not_configured',503);}
}
/** null when no webhook secret is mounted (webhooks then stay off; polling still works). */
export async function readWebhookSecret():Promise<string|null>{
 if(!enduteEnabled())return null;
 try{return await readSecret('/run/secrets/endute_webhook_secret',WEBHOOK_SECRET_FORMAT,300);}catch{return null;}
}
