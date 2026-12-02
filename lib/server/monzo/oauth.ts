import {randomBytes,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {forOwner} from '../db';
import {bankLock} from '../banking/runtime-storage';
import {assertAccountUnlinked} from '../banking/service';
import {fingerprint} from '../encryption';
import {HttpError} from '../http';
import {MonzoClient} from './client';
import {monzoConfiguration,type PrivateMonzoConfig} from './configuration';
import {monzoLock,monzoSchemaReady,loadMonzoState,saveMonzoState,listMonzoStates,connectionView} from './storage';
import {instant,type Kind,type State,type Connection,type MonzoToken} from './types';
export const returnSchema=z.object({state:z.string().regex(/^[A-Za-z0-9_-]{43}$/),code:z.string().min(1).max(1024).regex(/^[\x21-\x7e]+$/).nullable(),error:z.enum(['access_denied','cancelled']).nullable(),expiresAt:instant}).strict();
export type MonzoReturn=z.infer<typeof returnSchema>;
interface Store {
 transaction<T>(owner:string,work:(c:PoolClient)=>Promise<T>):Promise<T>;
 list<K extends Kind>(c:PoolClient,owner:string,kind:K):Promise<{id:string;version:number;data:State<K>}[]>;
 load<K extends Kind>(c:PoolClient,owner:string,id:string,kind:K):Promise<{version:number;data:State<K>}|null>;
 save<K extends Kind>(c:PoolClient,owner:string,id:string,kind:K,version:number,data:State<K>):Promise<number>;
}
const now=()=>new Date().toISOString();
export const sessionDigest=(session:string)=>fingerprint({purpose:'monzo-session-v1',session});
const stateDigest=(state:string)=>fingerprint({purpose:'monzo-state-v1',state});
const stale=()=>new HttpError(409,'Monzo connection changed. Reload or authorise again.');
const defaultStore:Store={transaction:(owner,fn)=>forOwner(owner,async c=>{if(!await monzoSchemaReady(c))throw new HttpError(503,'Monzo setup is incomplete');for(const prefix of ['accounts:','planning:'])await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[prefix+owner]);await bankLock(c,owner);await monzoLock(c,owner);return fn(c);}),list:listMonzoStates,load:loadMonzoState,save:saveMonzoState};
export class MonzoLifecycle {
 constructor(private store:Store=defaultStore,private provider:Pick<MonzoClient,'exchange'|'refresh'|'accounts'|'revoke'>=new MonzoClient(monzoConfiguration),private configuration:()=>Promise<PrivateMonzoConfig>=monzoConfiguration){}
 private async config(owner:string){const c=await this.configuration();if(c.ownerId!==owner)throw new HttpError(403,'Monzo is configured for a different workspace');return c;}
 async start(owner:string,session:string){
  const config=await this.config(owner),state=randomBytes(32).toString('base64url');
  await this.store.transaction(owner,async c=>{
   const connections=await this.store.list(c,owner,'connection');if(connections.some(r=>!['disconnected','revocation_uncertain','reconnect'].includes(r.data.phase)))throw new HttpError(409,'Disconnect your existing Monzo connection before authorising again');
   const attempts=await this.store.list(c,owner,'attempt');if(attempts.some(r=>r.data.phase==='exchanging'&&Date.parse(r.data.expiresAt)>Date.now()))throw new HttpError(409,'Monzo authorisation is already running');for(const row of attempts)if(row.data.phase==='pending'){row.version=await this.store.save(c,owner,row.id,'attempt',row.version,{...row.data,phase:'cancelled'});row.data.phase='cancelled';}
   const reusable=attempts.length>=100?attempts.find(r=>r.data.phase!=='exchanging'||Date.parse(r.data.expiresAt)<=Date.now()):null;if(attempts.length>=100&&!reusable)throw stale();
   await this.store.save(c,owner,reusable?.id??randomUUID(),'attempt',reusable?.version??0,{sessionDigest:sessionDigest(session),stateDigest:stateDigest(state),redirectUri:config.redirectUri,expiresAt:new Date(Date.now()+600000).toISOString(),phase:'pending',connectionId:null});
  });
  const url=new URL('https://auth.monzo.com/');url.search=new URLSearchParams({client_id:config.clientId,redirect_uri:config.redirectUri,response_type:'code',state}).toString();return {authorizationUrl:url.href};
 }
 async complete(owner:string,session:string,input:MonzoReturn){
  const config=await this.config(owner),returned=returnSchema.parse(input);if(Date.parse(returned.expiresAt)<=Date.now())throw stale();
  const claimed=await this.store.transaction(owner,async c=>{
   const row=(await this.store.list(c,owner,'attempt')).find(r=>r.data.stateDigest===stateDigest(returned.state));
   if(!row||row.data.sessionDigest!==sessionDigest(session)||row.data.redirectUri!==config.redirectUri||row.data.phase!=='pending'||Date.parse(row.data.expiresAt)<=Date.now())throw stale();
   if(returned.error||!returned.code){await this.store.save(c,owner,row.id,'attempt',row.version,{...row.data,phase:'cancelled'});return null;}
   const id=randomUUID();const version=await this.store.save(c,owner,row.id,'attempt',row.version,{...row.data,phase:'exchanging',connectionId:id});return {...row,version,connectionId:id};
  });
  if(!claimed)throw new HttpError(400,'Monzo authorisation was cancelled');
  let token:MonzoToken;
  try{token=await this.provider.exchange(returned.code!,AbortSignal.timeout(12000));}
  catch{await this.store.transaction(owner,async c=>{const row=await this.store.load(c,owner,claimed.id,'attempt');if(row?.data.phase==='exchanging')await this.store.save(c,owner,claimed.id,'attempt',row.version,{...row.data,phase:'uncertain'});});throw new HttpError(409,'Monzo authorisation could not be confirmed. Start again.');}
  let connectionId:string=claimed.connectionId;
  try{return await this.store.transaction(owner,async c=>{
   const row=await this.store.load(c,owner,claimed.id,'attempt');if(!row||row.version!==claimed.version||row.data.phase!=='exchanging'||Date.parse(row.data.expiresAt)<=Date.now())throw stale();
   const prior=(await this.store.list(c,owner,'connection')).find(r=>(r.data.providerUserId??r.data.token?.providerUserId)===token.providerUserId);
   if(prior){if(!['disconnected','revocation_uncertain','reconnect'].includes(prior.data.phase))throw stale();for(const mapping of prior.data.mappings)await assertAccountUnlinked(c,owner,mapping.accountId);connectionId=prior.id;}
   const data:Connection={providerUserId:token.providerUserId,generation:(prior?.data.generation??0)+1,phase:'awaiting_approval',token,lease:null,choices:(prior?.data.choices??[]).map(choice=>({...choice,disabled:true})),mappings:prior?.data.mappings??[],sources:prior?.data.sources??[],preview:null,updatedAt:now()};
   const version=await this.store.save(c,owner,connectionId,'connection',prior?.version??0,data);await this.store.save(c,owner,claimed.id,'attempt',row.version,{...row.data,phase:'completed',connectionId});return connectionView(connectionId,version,data);
  });}catch{ // A lost COMMIT acknowledgement must be resolved before any cleanup.
   const saved=await this.store.transaction(owner,c=>this.store.load(c,owner,connectionId,'connection'));
   if(saved?.data.token?.accessToken===token.accessToken)return connectionView(connectionId,saved.version,saved.data);
   throw new HttpError(409,'Monzo authorisation outcome is uncertain. Reload before reconnecting.');
  }
 }
 async access<T>(owner:string,id:string,work:(token:MonzoToken,signal:AbortSignal)=>Promise<T>,expectedVersion?:number,allowPending=false,apply?:(state:Connection,result:T)=>Connection):Promise<T>{
  await this.config(owner);const leaseId=randomUUID();
  const claim=await this.store.transaction(owner,async c=>{
   const row=await this.store.load(c,owner,id,'connection');if(!row||!row.data.token||(!allowPending&&row.data.phase!=='connected')||(allowPending&&!['connected','awaiting_approval'].includes(row.data.phase))||(expectedVersion!==undefined&&row.version!==expectedVersion))throw stale();
   if(row.data.lease){if(Date.parse(row.data.lease.until)>Date.now())throw new HttpError(409,'A Monzo request is already running');if(row.data.lease.kind==='refresh'){await this.store.save(c,owner,id,'connection',row.version,{...row.data,phase:'reconnect',generation:row.data.generation+1,lease:null,preview:null});return null;}}
   const refresh=Date.parse(row.data.token.expiresAt)<=Date.now()+30000;
   const data={...row.data,lease:{id:leaseId,kind:refresh?'refresh' as const:'read' as const,until:new Date(Date.now()+120000).toISOString()}};
   const version=await this.store.save(c,owner,id,'connection',row.version,data);return {version,data,refresh};
  });
  if(!claim)throw new HttpError(409,'Monzo refresh outcome was uncertain. Authorise again.');
  let token=claim.data.token!;
  if(claim.refresh){
   try{token=await this.provider.refresh(token,AbortSignal.timeout(12000));await this.store.transaction(owner,async c=>{const row=await this.store.load(c,owner,id,'connection');if(!row||row.data.generation!==claim.data.generation||row.data.lease?.id!==leaseId)throw stale();await this.store.save(c,owner,id,'connection',row.version,{...row.data,token,lease:{...row.data.lease,kind:'read'},updatedAt:now()});});}
   catch{const durable=await this.store.transaction(owner,c=>this.store.load(c,owner,id,'connection'));if(!durable||durable.data.generation!==claim.data.generation||durable.data.lease?.id!==leaseId||!['connected','awaiting_approval'].includes(durable.data.phase)||Date.parse(durable.data.lease.until)<=Date.now()||durable.data.token?.accessToken!==token.accessToken||token.accessToken===claim.data.token!.accessToken){await this.failLease(owner,id,leaseId,true);throw new HttpError(409,'Monzo refresh could not be confirmed. Authorise again.');}}
  }
  try{const result=await work(token,AbortSignal.timeout(90000));await this.store.transaction(owner,async c=>{const row=await this.store.load(c,owner,id,'connection');if(!row||row.data.generation!==claim.data.generation||row.data.lease?.id!==leaseId||Date.parse(row.data.lease.until)<=Date.now()||!['connected','awaiting_approval'].includes(row.data.phase))throw stale();await this.store.save(c,owner,id,'connection',row.version,{...(apply?apply(row.data,result):row.data),lease:null,updatedAt:now()});});return result;}
  catch(error){await this.failLease(owner,id,leaseId,false);throw error;}
 }
 private async failLease(owner:string,id:string,leaseId:string,reconnect:boolean){await this.store.transaction(owner,async c=>{const row=await this.store.load(c,owner,id,'connection');if(row?.data.lease?.id===leaseId)await this.store.save(c,owner,id,'connection',row.version,{...row.data,lease:null,phase:reconnect?'reconnect':row.data.phase,preview:reconnect?null:row.data.preview,generation:row.data.generation+(reconnect?1:0),updatedAt:now()});});}
 async approval(owner:string,id:string,version:number){await this.access(owner,id,(token,signal)=>this.provider.accounts(token,signal),version,true);return this.store.transaction(owner,async c=>{const row=await this.store.load(c,owner,id,'connection');if(!row||!['awaiting_approval','connected'].includes(row.data.phase)||row.data.lease)throw stale();const data={...row.data,phase:'connected' as const,updatedAt:now()};return connectionView(id,await this.store.save(c,owner,id,'connection',row.version,data),data);});}
 async disconnect(owner:string,id:string,version:number){await this.config(owner);const claimed=await this.store.transaction(owner,async c=>{const row=await this.store.load(c,owner,id,'connection');if(!row||row.version!==version)throw stale();const data={...row.data,providerUserId:row.data.providerUserId??row.data.token?.providerUserId,generation:row.data.generation+1,phase:'revocation_uncertain' as const,lease:null,preview:null,updatedAt:now()};const next=await this.store.save(c,owner,id,'connection',row.version,data);return {data,version:next};});
  let revoked=false;try{if(claimed.data.token)await this.provider.revoke(claimed.data.token,AbortSignal.timeout(12000));revoked=true;}catch{}
  return this.store.transaction(owner,async c=>{const row=await this.store.load(c,owner,id,'connection');if(!row||row.data.generation!==claimed.data.generation)throw stale();const data={...row.data,phase:revoked?'disconnected' as const:'revocation_uncertain' as const,token:revoked?null:row.data.token,updatedAt:now()};return connectionView(id,await this.store.save(c,owner,id,'connection',row.version,data),data);});
 }
}
export const monzoLifecycle=()=>new MonzoLifecycle();
