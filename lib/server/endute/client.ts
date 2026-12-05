import {z} from 'zod';
import {accountSchema,balanceSchema,connectionSchema,errorEnvelope,pageSchema,transactionSchema,type EnduteAccount,type EnduteBalance,type EnduteConnection,type EnduteTransaction} from './schemas';
export const ENDUTE_BASE='https://api.endute.com/v1';
export const ENDUTE_HOST='api.endute.com';
export type EnduteErrorCode='invalid_api_key'|'not_authenticated'|'user_inactive'|'subscription_lapsed'|'demo_account'|'connect_not_available'|'not_found'|'throttled'|'unavailable'|'invalid_response'|'limit'|'invalid_input'|'not_configured';
export class EnduteError extends Error {
 constructor(public code:EnduteErrorCode,public status=502,public retryAfterMs?:number){super('Endute request could not be completed.');}
}
const MAX_BODY=2*1024*1024,TIMEOUT_MS=15000,MAX_RETRY_AFTER_MS=30000,MAX_RETRIES=2;
const uuid=z.string().uuid();
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export interface InvalidRow {index:number;id:string|null;reason:string;date:string|null;description:string|null;amount:string|null}
const brief=(v:unknown,max:number)=>{if(typeof v==='number')v=String(v);return typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max)||null:null;};
export interface TransactionRead {rows:EnduteTransaction[];invalid:InvalidRow[];pages:number;complete:boolean;duplicates:number}
export interface ClientOptions {transport?:typeof fetch;sleep?:(ms:number)=>Promise<void>;timeoutMs?:number}
function retryAfter(value:string|null,now=Date.now()):number|undefined{
 if(!value)return undefined;if(/^\d{1,6}$/.test(value.trim()))return Number(value)*1000;
 const when=Date.parse(value);return Number.isNaN(when)?undefined:Math.max(0,when-now);
}
const serverCodes:Record<string,EnduteErrorCode>={invalid_api_key:'invalid_api_key',not_authenticated:'not_authenticated',user_inactive:'user_inactive',subscription_lapsed:'subscription_lapsed',demo_account:'demo_account',connect_not_available:'connect_not_available',not_found:'not_found',throttled:'throttled'};
export function mapError(status:number,body:unknown,retryAfterMs?:number):EnduteError{
 const parsed=errorEnvelope.safeParse(body),code=parsed.success?serverCodes[parsed.data.error.code]:undefined;
 if(code)return new EnduteError(code,status,retryAfterMs);
 if(status===401)return new EnduteError('not_authenticated',status);
 if(status===403)return new EnduteError('subscription_lapsed',status);
 if(status===404)return new EnduteError('not_found',status);
 if(status===429)return new EnduteError('throttled',status,retryAfterMs);
 return new EnduteError('unavailable',status);
}
/** Read-only Bearer client. The key is fetched per call from `readKey` and never stored, logged or returned. */
export class EnduteClient {
 private transport:typeof fetch;private sleep:(ms:number)=>Promise<void>;private timeout:number;
 constructor(private readKey:()=>Promise<string>,options:ClientOptions={}){this.transport=options.transport??fetch;this.sleep=options.sleep??(ms=>new Promise(r=>setTimeout(r,ms)));this.timeout=options.timeoutMs??TIMEOUT_MS;}
 // Only absolute URLs on api.endute.com over https are ever requested (guards a poisoned `next` link).
 private checked(raw:string,allowedPath:(p:string)=>boolean):URL{
  let url:URL;try{url=new URL(raw);}catch{throw new EnduteError('invalid_response');}
  if(url.protocol!=='https:'||url.hostname!==ENDUTE_HOST||url.port!==''||url.username||url.password||url.hash||!allowedPath(url.pathname))throw new EnduteError('invalid_response');
  return url;
 }
 private async get(url:URL,signal?:AbortSignal):Promise<unknown>{
  const key=await this.readKey();
  for(let attempt=0;;attempt++){
   let response:Response;
   try{response=await this.transport(url,{method:'GET',headers:{Accept:'application/json',Authorization:'Bearer '+key},redirect:'error',cache:'no-store',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(this.timeout)]):AbortSignal.timeout(this.timeout)});}
   catch{throw new EnduteError('unavailable');}
   if(response.status>=300&&response.status<400)throw new EnduteError('invalid_response');
   const reader=response.body?.getReader();let bytes=0;const chunks:Uint8Array[]=[];
   if(reader)try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>MAX_BODY){await reader.cancel();throw new EnduteError('limit');}chunks.push(next.value);}}finally{reader.releaseLock();}
   let body:unknown=null;try{body=bytes?JSON.parse(Buffer.concat(chunks).toString('utf8')):null;}catch{if(response.ok)throw new EnduteError('invalid_response');}
   if(response.ok)return body;
   const wait=retryAfter(response.headers.get('retry-after'));
   if(response.status===429&&attempt<MAX_RETRIES&&wait!==undefined&&wait<=MAX_RETRY_AFTER_MS){await this.sleep(wait);continue;}
   throw mapError(response.status,body,wait);
  }
 }
 private list<T>(body:unknown,schema:z.ZodType<T>):T[]{
  const rows=Array.isArray(body)?body:pageSchema.safeParse(body).data?.results;if(!rows)throw new EnduteError('invalid_response');
  const out:T[]=[];for(const row of rows){const parsed=schema.safeParse(row);if(!parsed.success)throw new EnduteError('invalid_response');out.push(parsed.data);}
  return out;
 }
 async connections(signal?:AbortSignal):Promise<EnduteConnection[]>{return this.list(await this.get(this.checked(ENDUTE_BASE+'/connections',p=>p==='/v1/connections'),signal),connectionSchema);}
 async accounts(signal?:AbortSignal):Promise<EnduteAccount[]>{return this.list(await this.get(this.checked(ENDUTE_BASE+'/accounts',p=>p==='/v1/accounts'),signal),accountSchema);}
 async balance(accountId:string,signal?:AbortSignal):Promise<EnduteBalance>{
  uuid.parse(accountId);const parsed=balanceSchema.safeParse(await this.get(this.checked(`${ENDUTE_BASE}/accounts/${accountId}/balances`,p=>p===`/v1/accounts/${accountId}/balances`),signal));
  if(!parsed.success)throw new EnduteError('invalid_response');return parsed.data;
 }
 /** Newest-first cursor pages. Invalid rows are reported, never dropped silently; hitting the page cap means incomplete. */
 async transactions(accountId:string,range:{from:string;to:string},options:{maxPages?:number;signal?:AbortSignal}={}):Promise<TransactionRead>{
  uuid.parse(accountId);day.parse(range.from);day.parse(range.to);
  const path=`/v1/accounts/${accountId}/transactions`,maxPages=options.maxPages??20;
  const first=new URL(ENDUTE_BASE+`/accounts/${accountId}/transactions`);first.searchParams.set('from',range.from);first.searchParams.set('to',range.to);first.searchParams.set('include_pending','false');
  let url:URL|null=this.checked(first.href,p=>p===path);const rows:EnduteTransaction[]=[],invalid:InvalidRow[]=[],seenIds=new Set<string>(),seenUrls=new Set<string>();let pages=0,duplicates=0,complete=false,index=0;
  while(url&&pages<maxPages){
   if(seenUrls.has(url.href))throw new EnduteError('invalid_response');seenUrls.add(url.href);
   const page=pageSchema.safeParse(await this.get(url,options.signal));if(!page.success)throw new EnduteError('invalid_response');pages++;
   for(const raw of page.data.results){
    const parsed=transactionSchema.safeParse(raw);
    if(!parsed.success){const id=(raw&&typeof raw==='object'&&typeof (raw as {id?:unknown}).id==='string'&&uuid.safeParse((raw as {id:string}).id).success)?(raw as {id:string}).id:null;{const r=(raw&&typeof raw==='object'?raw:{}) as Record<string,unknown>;invalid.push({index,id,reason:'schema',date:brief(r.booking_date,10),description:brief(r.description,80),amount:brief(r.amount,20)});}}
    else if(seenIds.has(parsed.data.id))duplicates++;
    else{seenIds.add(parsed.data.id);rows.push(parsed.data);}
    index++;
   }
   if(page.data.next)url=this.checked(page.data.next,p=>p===path);else{url=null;complete=true;}
  }
  return {rows,invalid,pages,complete,duplicates};
 }
}
