import {z} from 'zod';
import {monzoAccountLabel} from '@/lib/domain/monzo-presentation';
import {opaque,providerId,instant,tokenSchema,balanceSchema,potSchema,transactionSchema,MonzoError,type MonzoToken,type MonzoAccount,type MonzoPage,type MonzoCredentials,type MonzoRange} from './types';
const object=z.record(z.string(),z.unknown());
const money=(value:unknown)=>{if(typeof value!=='number'||!Number.isSafeInteger(value)||Math.abs(value)>9999999999)throw new MonzoError('INVALID_RESPONSE');return BigInt(value).toString();};
const currency=z.string().regex(/^[A-Z]{3}$/);
const cleanText=(value:unknown,max:number)=>{const text=z.string().max(max).parse(value);if(/[\u0000-\u001f\u007f]/.test(text))throw new MonzoError('INVALID_RESPONSE');return text;};
const canonicalTime=(value:unknown)=>new Date(instant.parse(value)).toISOString();
export function normaliseBalance(raw:unknown){const value=object.parse(raw);return balanceSchema.parse({availableMinor:money(value.balance),currency:currency.parse(value.currency),observedAt:new Date().toISOString()});}
// Monzo returns `counterparty` on bank transfers in practice, but the public
// reference does not document it, so it is optional and ignored when absent
// or malformed rather than rejecting the transaction.
function payeeOf(raw:unknown){if(!raw||typeof raw!=='object'||Array.isArray(raw))return {};const name=(raw as Record<string,unknown>).name;if(typeof name!=='string'||name.length>256||/[\u0000-\u001f\u007f]/.test(name))return {};const clean=name.trim().replace(/\s+/g,' ').slice(0,80);return clean?{payee:clean}:{};}
export function normaliseTransaction(raw:unknown,accountId:string){
 const value=object.parse(raw);providerId.parse(accountId);
 if(value.account_id!==undefined&&value.account_id!==accountId)throw new MonzoError('INVALID_RESPONSE');
 const id=providerId.parse(value.id),amountMinor=money(value.amount),unit=currency.parse(value.currency),created=canonicalTime(value.created),settled=value.settled===undefined?null:value.settled===''?'':canonicalTime(value.settled);
 const declined=value.decline_reason!==undefined&&cleanText(value.decline_reason,80).length>0;
 const status=declined?'declined':settled===null||amountMinor==='0'||unit!=='GBP'?'review':settled===''?'pending':'booked';
 return transactionSchema.parse({id,accountId,amountMinor,currency:unit,created,settled,date:created.slice(0,10),description:cleanText(value.description??'',2048),status,reportSafe:typeof value.merchant==='string'?/^merch_[A-Za-z0-9_]+$/.test(value.merchant):false,...(typeof value.category==='string'&&/^[a-z0-9_]{1,64}$/.test(value.category)?{category:value.category}:{}),...payeeOf(value.counterparty),...(value.is_load===true&&BigInt(amountMinor)>0n?{isLoad:true as const}:{})});
}
export class MonzoClient {
 constructor(private credentials:()=>Promise<MonzoCredentials>,private transport:typeof fetch=fetch){}
 private async request(path:string,params:URLSearchParams,signal:AbortSignal,token?:MonzoToken,form=false,empty=false):Promise<Record<string,unknown>>{
  try{
   const url=new URL(path,'https://api.monzo.com');
   if(url.origin!=='https://api.monzo.com'||!['/oauth2/token','/oauth2/logout','/accounts','/balance','/pots','/transactions','/webhooks'].includes(url.pathname)||url.hash||url.search)throw new MonzoError('INVALID_INPUT',400);
   const headers:Record<string,string>={Accept:'application/json'};
   if(token)headers.Authorization='Bearer '+tokenSchema.parse(token).accessToken;
   if(form)headers['Content-Type']='application/x-www-form-urlencoded';else url.search=params.toString();
   const response=await this.transport(url,{method:form?'POST':'GET',headers,body:form?params.toString():undefined,redirect:'error',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])});
   if(response.status>=300&&response.status<400)throw new MonzoError('INVALID_RESPONSE');
   const reader=response.body?.getReader();let bytes=0;const chunks:Uint8Array[]=[];
   if(reader)try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>2*1024*1024){await reader.cancel();throw new MonzoError('LIMIT');}chunks.push(next.value);}}finally{reader.releaseLock();}
   if(!response.ok)throw new MonzoError(response.status===401?'REAUTHENTICATE':response.status===403?'PERMISSION_REQUIRED':response.status===429?'RATE_LIMITED':'UNAVAILABLE',response.status);
   if(empty&&bytes===0)return {};
   return object.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  }catch(error){if(error instanceof MonzoError)throw error;throw new MonzoError(signal.aborted?'UNAVAILABLE':'INVALID_RESPONSE');}
 }
 private async config(){const c=await this.credentials();opaque.parse(c.clientId);opaque.parse(c.clientSecret);const url=new URL(c.redirectUri);if(url.username||url.password||url.search||url.hash||url.pathname!=='/api/monzo/callback'||(url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname))))throw new MonzoError('INVALID_INPUT',400);return c;}
 private token(raw:Record<string,unknown>,clientId:string){
  if(raw.client_id!==clientId||typeof raw.token_type!=='string'||raw.token_type.toLowerCase()!=='bearer'||!Number.isSafeInteger(raw.expires_in)||(raw.expires_in as number)<=0||(raw.expires_in as number)>604800)throw new MonzoError('INVALID_RESPONSE');
  return tokenSchema.parse({accessToken:raw.access_token,refreshToken:raw.refresh_token??null,expiresAt:new Date(Date.now()+(raw.expires_in as number)*1000).toISOString(),providerUserId:raw.user_id});
 }
 async exchange(code:string,signal:AbortSignal){opaque.parse(code);const c=await this.config();return this.token(await this.request('/oauth2/token',new URLSearchParams({grant_type:'authorization_code',client_id:c.clientId,client_secret:c.clientSecret,redirect_uri:c.redirectUri,code}),signal,undefined,true),c.clientId);}
 async refresh(token:MonzoToken,signal:AbortSignal){const old=tokenSchema.parse(token);if(!old.refreshToken)throw new MonzoError('REAUTHENTICATE',401);const c=await this.config(),next=this.token(await this.request('/oauth2/token',new URLSearchParams({grant_type:'refresh_token',client_id:c.clientId,client_secret:c.clientSecret,refresh_token:old.refreshToken}),signal,undefined,true),c.clientId);if(next.providerUserId!==old.providerUserId)throw new MonzoError('INVALID_RESPONSE');return next;}
 async accounts(token:MonzoToken,signal:AbortSignal):Promise<MonzoAccount[]>{
  const rows:MonzoAccount[]=[];
  for(const type of ['uk_retail','uk_retail_joint']){
   const data=await this.request('/accounts',new URLSearchParams({account_type:type}),signal,token);
   for(const raw of z.array(object).max(100).parse(data.accounts)){
    const id=providerId.parse(raw.id);if(!id.startsWith('acc_')||rows.some(a=>a.id===id))throw new MonzoError('INVALID_RESPONSE');
    const actual=raw.type===undefined?type:cleanText(raw.type,80),closed=raw.closed===undefined?false:z.boolean().parse(raw.closed);
    rows.push({id,name:monzoAccountLabel(cleanText(raw.description??'Monzo account',256).trim().slice(0,80)||'Monzo account',actual),accountType:actual,kind:!closed&&actual===type?'current':'unknown',closed});
   }
  }
  return rows;
 }
 async balance(token:MonzoToken,accountId:string,signal:AbortSignal){providerId.parse(accountId);if(!accountId.startsWith('acc_'))throw new MonzoError('INVALID_INPUT',400);return normaliseBalance(await this.request('/balance',new URLSearchParams({account_id:accountId}),signal,token));}
 async pots(token:MonzoToken,accountId:string,signal:AbortSignal){providerId.parse(accountId);if(!accountId.startsWith('acc_'))throw new MonzoError('INVALID_INPUT',400);const response=await this.request('/pots',new URLSearchParams({current_account_id:accountId}),signal,token),seen=new Set<string>();return z.array(object).max(100).parse(response.pots).map(raw=>{const id=providerId.parse(raw.id);if(!id.startsWith('pot_')||seen.has(id))throw new MonzoError('INVALID_RESPONSE');seen.add(id);return potSchema.parse({id,parentId:accountId,name:cleanText(raw.name,256).trim().slice(0,80)||'Monzo pot',availableMinor:money(raw.balance),currency:currency.parse(raw.currency),deleted:z.boolean().parse(raw.deleted),observedAt:new Date().toISOString()});});}
 async transactions(token:MonzoToken,accountId:string,range:MonzoRange,cursor:string|null,signal:AbortSignal):Promise<MonzoPage>{
  providerId.parse(accountId);if(!accountId.startsWith('acc_'))throw new MonzoError('INVALID_INPUT',400);
  const from=canonicalTime(range.from),to=canonicalTime(range.to),span=Date.parse(to)-Date.parse(from);if(span<=0||span>90*86400000)throw new MonzoError('INVALID_INPUT',400);
  if(cursor){providerId.parse(cursor);if(!cursor.startsWith('tx_'))throw new MonzoError('INVALID_INPUT',400);}
  const response=await this.request('/transactions',new URLSearchParams({account_id:accountId,since:cursor??from,before:to,limit:'100'}),signal,token);
  const rows=z.array(object).max(100).parse(response.transactions).map(raw=>normaliseTransaction(raw,accountId));
  if(new Set(rows.map(r=>r.id)).size!==rows.length||rows.some((r,index)=>r.created<from||r.created>=to||(index>0&&r.created<rows[index-1].created)))throw new MonzoError('INVALID_RESPONSE');
  // An inclusive cursor boundary may repeat; consumers de-duplicate the same
  // exact row and reject conflict/non-progress across pages.
  const nextCursor=rows.length===100?rows.at(-1)!.id:null;if(nextCursor!==null&&nextCursor===cursor)throw new MonzoError('LIMIT');
  return {rows,nextCursor,complete:rows.length<100};
 }
 // Webhooks: registration is a write to the user's Monzo account, made only
 // from an explicit signed-in action (see lib/server/monzo/webhook.ts).
 async webhooks(token:MonzoToken,accountId:string,signal:AbortSignal){providerId.parse(accountId);if(!accountId.startsWith('acc_'))throw new MonzoError('INVALID_INPUT',400);const response=await this.request('/webhooks',new URLSearchParams({account_id:accountId}),signal,token);return z.array(object).max(100).parse(response.webhooks).map(raw=>({id:providerId.parse(raw.id),url:typeof raw.url==='string'?raw.url:''}));}
 async registerWebhook(token:MonzoToken,accountId:string,url:string,signal:AbortSignal){providerId.parse(accountId);if(!accountId.startsWith('acc_'))throw new MonzoError('INVALID_INPUT',400);const target=new URL(url);if(target.protocol!=='https:'||target.username||target.password||target.search||target.hash)throw new MonzoError('INVALID_INPUT',400);await this.request('/webhooks',new URLSearchParams({account_id:accountId,url:target.href}),signal,token,true);}
 async revoke(token:MonzoToken,signal:AbortSignal){await this.request('/oauth2/logout',new URLSearchParams(),signal,token,true,true);}
}
