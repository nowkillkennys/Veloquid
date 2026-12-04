import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {applyAutoTagRules} from '@/lib/domain/auto-tags';
import {categoryTrusted} from '@/lib/domain/endute-categories';
import {forOwner} from '../db';
import {HttpError,uuid} from '../http';
import {open,seal,fingerprint} from '../encryption';
import {readAccountsWithin} from '../accounts';
import {loadLedger,storeLedger,type Transaction} from '../ledger-storage';
import {captureBalanceSnapshot} from '../balance-snapshots';
import {loadTags} from '../tags';
import type {AccountDetails} from '@/lib/domain/accounts';
import {reconcile,type SourceRecord} from '../banking/reconcile';
import {assertAccountUnlinked} from '../banking/service';
import {bankLock} from '../banking/runtime-storage';
import {listMonzoStates,monzoSchemaReady} from '../monzo/storage';
import {EnduteClient,EnduteError,type TransactionRead} from './client';
import {enduteConfiguredFor,readEnduteKey} from './configuration';
import {balanceMinor,storedBalance,transactionMinor,MoneyError} from './money';
import {applyEnduteCategories,payeeOf} from './categories';
import {classifyTransfers,type TransferRow} from './transfers';
import {enduteLock,endutePresent,loadWorkspace,saveWorkspace} from './storage';
import {combinedSchema,mappedTypes,sourceSchema,type MappedType,type SnapshotAccount,type Workspace} from './types';
import type {EnduteAccount,EnduteConnection,EnduteTransaction} from './schemas';

export const OVERLAP_DAYS=10,FULL_EVERY_DAYS=7,MAX_HISTORY_DAYS=730,ROUTINE_PAGES=20,FULL_PAGES=40,LEDGER_LIMIT=1000,PREVIEW_MINUTES=15;
const now=()=>new Date().toISOString();
const today=()=>new Date().toISOString().slice(0,10);
const addDays=(d:string,n:number)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const changed=()=>new HttpError(409,'Endute data or saved records changed. Review the combined import again.');
export const provider=()=>new EnduteClient(readEnduteKey);

// ---- exclusive per-owner execution (webhook bursts, poll and manual sync never overlap in one process) ----
const running=new Map<string,Promise<unknown>>();
export function exclusive<T>(owner:string,work:()=>Promise<T>):Promise<T>{
 const next=(running.get(owner)??Promise.resolve()).catch(()=>{}).then(work);running.set(owner,next);
 return next.finally(()=>{if(running.get(owner)===next)running.delete(owner);});
}
async function locks(c:PoolClient,owner:string){for(const prefix of ['accounts:','planning:'])await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[prefix+owner]);await bankLock(c,owner);await enduteLock(c,owner);}
async function configured(owner:string){if(!enduteConfiguredFor(owner))throw new HttpError(403,'Endute is not set up for this workspace');}
async function ready(owner:string){return forOwner(owner,c=>endutePresent(c));}
export const kindOf=(t:string):MappedType|null=>(mappedTypes as readonly string[]).includes(t)?t as MappedType:null;
const localKind=(t:MappedType)=>t;

// ---- Skipping accounts already connected directly (Monzo) ----
export const isMonzoInstitution=(name:string)=>/\bmonzo\b/i.test(name);
export function directDuplicate(account:{institution:string},monzoConnected:boolean){return monzoConnected&&isMonzoInstitution(account.institution);}
async function monzoConnected(c:PoolClient,owner:string){
 if(!await monzoSchemaReady(c))return false;
 return (await listMonzoStates(c,owner,'connection')).some(r=>r.data.phase==='connected'&&r.data.mappings.length>0);
}

// ---- Eligibility ----
export function eligibility(a:Pick<SnapshotAccount,'type'|'currency'|'sandbox'>,ws:Pick<Workspace,'settings'|'mappings'>):{ok:true}|{ok:false;reason:string}{
 if(!kindOf(a.type))return {ok:false,reason:'Only current, savings and credit card accounts can be imported.'};
 if(a.currency!=='GBP')return {ok:false,reason:'Only GBP accounts can be imported.'};
 if(a.sandbox&&!ws.settings.allowSandbox)return {ok:false,reason:'Sandbox (synthetic) accounts are refused in this workspace.'};
 if(!a.sandbox&&ws.settings.allowSandbox)return {ok:false,reason:'This workspace only accepts Endute sandbox data.'};
 if(ws.mappings.some(m=>m.sandbox!==a.sandbox))return {ok:false,reason:'Sandbox and real accounts are never mixed.'};
 return {ok:true};
}
const snapshotOf=(a:EnduteAccount,dup:boolean):SnapshotAccount=>({id:a.id,institution:a.institution,name:a.name||a.institution,maskedIdentifier:a.masked_identifier??null,type:a.account_type,currency:a.currency,status:a.status??null,sandbox:a.sandbox,lastSyncedAt:a.last_synced_at??null,oldestBookingDate:a.oldest_booking_date??null,consentRenewalDue:a.consent_renewal_due??null,availableHistoryDays:a.available_history_days??null,directDuplicate:dup});
const connSnapshot=(c:EnduteConnection)=>({id:c.id,institution:c.institution,status:c.status,expiresAt:c.expires_at??null,sandbox:c.sandbox});

/** Maps provider failures onto the workspace pause state. */
export function pauseFor(error:unknown):Workspace['pause']{
 if(!(error instanceof EnduteError))return null;
 if(error.code==='subscription_lapsed')return 'subscription_lapsed';
 if(['invalid_api_key','not_authenticated','user_inactive'].includes(error.code))return 'invalid_key';
 if(['connect_not_available','demo_account'].includes(error.code))return 'not_available';
 return null;
}
export const failureMessage=(e:unknown)=>e instanceof EnduteError?(e.code==='subscription_lapsed'?'Endute subscription lapsed. Your data is kept and syncing is paused.':e.code==='invalid_api_key'||e.code==='not_authenticated'?'Endute rejected the API key. Create a new key in Endute and update the private key file.':e.code==='throttled'?'Endute asked us to slow down. Try again later.':e.code==='not_configured'?'Endute is not set up on this server.':'Endute could not complete this request. Try again later.'):e;
export async function recordFailure(owner:string,error:unknown,trigger:'manual'|'poll'|'webhook'|'import'){
 if(!await ready(owner))return;
 await forOwner(owner,async c=>{await enduteLock(c,owner);const row=await loadWorkspace(c,owner);if(!row.version)return;const pause=pauseFor(error);
  await saveWorkspace(c,owner,row.version,{...row.data,pause:pause??row.data.pause,lastRun:{at:now(),trigger,imported:0,transfers:0,ok:false,error:error instanceof EnduteError?error.code:'failed'}});});
}

// ---- Discovery ----
export async function discoverEndute(owner:string){
 await configured(owner);if(!await ready(owner))throw new HttpError(503,'Endute storage is not set up yet');
 const api=provider(),[connections,accounts]=await Promise.all([api.connections(),api.accounts()]);
 return forOwner(owner,async c=>{
  await locks(c,owner);const row=await loadWorkspace(c,owner),dup=await monzoConnected(c,owner);
  const data:Workspace={...row.data,connections:connections.map(connSnapshot).slice(0,100),accounts:accounts.slice(0,100).map(a=>snapshotOf(a,directDuplicate(a,dup))),snapshotAt:now(),pause:null,phase:'active'};
  const version=await saveWorkspace(c,owner,row.version,data);
  return discoveryView(version,data,await readAccountsWithin(c,owner));
 });
}
export function discoveryView(version:number,ws:Workspace,local:{id:string;name:string;kind:string;version:number}[]){
 return {version,settings:ws.settings,connections:ws.connections,
  accounts:ws.accounts.map(a=>{const e=eligibility(a,ws),mapped=ws.mappings.find(m=>m.endAccountId===a.id);
   return {...a,eligible:e.ok&&!mapped,reason:mapped?'Already linked.':e.ok?null:e.reason,linkedAccountId:mapped?.accountId??null,defaultAction:(e.ok&&!mapped&&!a.directDuplicate)?'create' as const:'skip' as const,duplicateOfDirect:a.directDuplicate};}),
  localAccounts:local.filter(a=>kindOf(a.kind)&&!ws.mappings.some(m=>m.accountId===a.id)).map(a=>({id:a.id,name:a.name,kind:a.kind,version:a.version}))};
}

// ---- Reading and normalising ----
export interface NormalRow {id:string;date:string;signedMinor:string;description:string;payee:string;category:string|null;trusted:boolean}
export function normaliseRows(rows:EnduteTransaction[]):{ok:NormalRow[];bad:{id:string;reason:'bad_amount'|'currency'}[]}{
 const ok:NormalRow[]=[],bad:{id:string;reason:'bad_amount'|'currency'}[]=[];
 for(const tx of rows){
  if(tx.currency!=='GBP'){bad.push({id:tx.id,reason:'currency'});continue;}
  let minor:string;try{minor=transactionMinor(tx.amount);}catch(e){if(e instanceof MoneyError){bad.push({id:tx.id,reason:'bad_amount'});continue;}throw e;}
  const date=tx.booking_date.slice(0,10),description=(tx.description??'').replace(/[\u0000-\u001f\u007f]/g,' ');
  ok.push({id:tx.id,date,signedMinor:minor,description,payee:payeeOf({...tx,description}),category:tx.enrichment?.category??null,trusted:categoryTrusted(tx.enrichment)});
 }
 return {ok,bad};
}
interface AccountRead {endAccountId:string;type:MappedType;read:TransactionRead|null;rows:NormalRow[];bad:{id:string|null;reason:string}[];balance:{minor:string;asOf:string|null;rounded:boolean;original:string}|null;full:boolean;readError:EnduteError|null}
async function readAccount(api:EnduteClient,endAccountId:string,type:MappedType,range:{from:string;to:string},maxPages:number,full:boolean):Promise<AccountRead>{
 const result:AccountRead={endAccountId,type,read:null,rows:[],bad:[],balance:null,full,readError:null};
 try{
  const read=await api.transactions(endAccountId,range,{maxPages}),n=normaliseRows(read.rows);result.read=read;result.rows=n.ok;result.bad=[...read.invalid.map(i=>({id:i.id,reason:'invalid_row'})),...n.bad];
 }catch(e){if(e instanceof EnduteError&&['throttled','unavailable','invalid_response','limit'].includes(e.code))result.readError=e;else throw e;}
 try{
  const b=await api.balance(endAccountId);
  if(b.balance&&(b.currency===undefined||b.currency===null||b.currency==='GBP')){const r=balanceMinor(b.balance);result.balance={minor:storedBalance(type,r.minor),asOf:b.fetched_at??null,rounded:r.rounded,original:b.balance};}
 }catch(e){if(!(e instanceof EnduteError&&['not_found','throttled','unavailable','invalid_response'].includes(e.code))&&!(e instanceof MoneyError))throw e;}
 return result;
}

// ---- Staging (discovery -> ONE combined review) ----
const stageInput=z.object({historyDays:z.number().int().min(30).max(MAX_HISTORY_DAYS).default(MAX_HISTORY_DAYS),useCategories:z.boolean().default(true),autoRefresh:z.boolean().default(true),
 selections:z.array(z.object({endAccountId:z.string().uuid(),action:z.enum(['create','match','skip']),accountId:z.string().uuid().nullable().optional(),accountVersion:z.number().int().positive().nullable().optional(),name:z.string().trim().min(1).max(80).optional(),allowDuplicate:z.boolean().optional()}).strict()).min(1).max(20)}).strict();
const confirmInput=z.object({previewId:z.string().uuid(),digest:z.string().regex(/^[a-f0-9]{64}$/),acknowledgeCombined:z.literal(true),autoRefresh:z.boolean(),useCategories:z.boolean()}).strict();
const sessionDigest=(session:string)=>fingerprint({purpose:'endute-session',session});

export async function stageCombined(owner:string,session:string,input:unknown){
 const body=stageInput.parse(input);await configured(owner);if(!await ready(owner))throw new HttpError(503,'Endute storage is not set up yet');
 const picks=body.selections.filter(s=>s.action!=='skip');if(!picks.length)throw new HttpError(400,'Choose at least one account to import');
 if(new Set(picks.map(p=>p.endAccountId)).size!==picks.length)throw changed();
 const initial=await forOwner(owner,async c=>{
  const row=await loadWorkspace(c,owner);
  const local=await readAccountsWithin(c,owner),ledger=await loadLedger(c,owner);
  const chosen=picks.map(p=>{
   const snap=row.data.accounts.find(a=>a.id===p.endAccountId),type=snap&&kindOf(snap.type);if(!snap||!type)throw changed();
   const e=eligibility(snap,row.data);if(!e.ok)throw new HttpError(409,e.reason);
   if(row.data.mappings.some(m=>m.endAccountId===snap.id))throw new HttpError(409,'That account is already linked.');
   if(snap.directDuplicate&&p.allowDuplicate!==true)throw new HttpError(409,'That account is already connected directly. Skip it, or confirm you want it counted twice.');
   let accountId:string|null=null,version:number|null=null;
   if(p.action==='match'){const a=local.find(x=>x.id===p.accountId);if(!a||a.version!==p.accountVersion||a.kind!==localKind(type)||row.data.mappings.some(m=>m.accountId===a.id))throw changed();accountId=a.id;version=a.version;}
   return {snap,type,action:p.action as 'create'|'match',accountId,version,name:(p.name??snap.name).slice(0,80)||snap.institution.slice(0,80)};
  });
  return {chosen,ledgerVersion:ledger.version,workspaceVersion:row.version};
 });
 const api=provider(),to=today(),preview:z.infer<typeof combinedSchema>['accounts']=[],rows:z.infer<typeof combinedSchema>['rows']=[];
 for(const item of initial.chosen){
  const oldest=item.snap.oldestBookingDate?.slice(0,10),floor=addDays(to,-body.historyDays),from=oldest&&oldest>floor?oldest:floor;
  const r=await readAccount(api,item.snap.id,item.type,{from,to},FULL_PAGES,true);if(r.readError)throw r.readError;
  for(const tx of r.rows){rows.push({reviewId:randomUUID(),endAccountId:item.snap.id,id:tx.id,date:tx.date,amountMinor:tx.signedMinor,description:tx.description.slice(0,2048),payee:tx.payee||null,category:tx.category?tx.category.slice(0,80):null,categoryTrusted:tx.trusted});}
  if(rows.length>LEDGER_LIMIT)throw new HttpError(409,'Too much history for the 1,000-transaction limit. Choose fewer accounts or a shorter history.');
  preview.push({endAccountId:item.snap.id,action:item.action,accountId:item.accountId,accountVersion:item.version,name:item.name,type:item.type,includeFrom:from,balance:r.balance,invalid:r.bad.length,complete:Boolean(r.read?.complete)&&r.bad.length===0});
 }
 return forOwner(owner,async c=>{
  await locks(c,owner);const row=await loadWorkspace(c,owner);if(row.version!==initial.workspaceVersion)throw changed();
  const ledger=await loadLedger(c,owner);if(ledger.version!==initial.ledgerVersion)throw changed();
  const id=randomUUID(),createdAt=now(),sd=sessionDigest(session),digest=fingerprint({purpose:'endute-combined-v1',owner,session:sd,id,createdAt,preview,rows,ledgerVersion:ledger.version});
  const combined=combinedSchema.parse({id,digest,sessionDigest:sd,createdAt,ledgerVersion:ledger.version,useCategories:body.useCategories,autoRefresh:body.autoRefresh,accounts:preview,rows});
  const version=await saveWorkspace(c,owner,row.version,{...row.data,combined});
  return combinedView(version,combined);
 });
}
export function combinedView(version:number,p:z.infer<typeof combinedSchema>){
 return {version,previewId:p.id,digest:p.digest,useCategories:p.useCategories,autoRefresh:p.autoRefresh,
  accounts:p.accounts.map(a=>({endAccountId:a.endAccountId,action:a.action,name:a.name,type:a.type,newAccount:a.action==='create',balance:a.balance,invalid:a.invalid,complete:a.complete,rows:p.rows.filter(r=>r.endAccountId===a.endAccountId).length})),
  rows:p.rows.map(r=>({rowId:r.reviewId,endAccountId:r.endAccountId,date:r.date,description:r.payee||r.description,amountMinor:r.amountMinor,category:r.category}))};
}
export async function reviewView(owner:string,session:string){
 await configured(owner);return forOwner(owner,async c=>{const row=await loadWorkspace(c,owner),p=row.data.combined;if(!p||p.sessionDigest!==sessionDigest(session))throw new HttpError(404,'No import is waiting for review');return combinedView(row.version,p);});
}

// ---- Applying reads to the ledger (shared by confirm and refresh) ----
export interface ApplyAccount {endAccountId:string;accountId:string;type:MappedType;rows:NormalRow[];bad:{id:string|null;reason:string}[];complete:boolean;balance:AccountRead['balance'];full:boolean;maxDate:string|null}
type Ctx={c:PoolClient;owner:string;ws:Workspace;ledger:{version:number;transactions:Transaction[];snapshots?:{date:string;totalMinor:string}[]};useCategories:boolean;trigger:'manual'|'poll'|'webhook'|'import'};
const equal=(a:SourceRecord['last'],b:SourceRecord['last'])=>a.signedMinor===b.signedMinor&&a.date===b.date&&a.description===b.description;
export async function applyReads(ctx:Ctx,accounts:ApplyAccount[]){
 const {c,owner,ws}=ctx;let transactions=ctx.ledger.transactions,sources:SourceRecord[]=ws.sources as SourceRecord[];
 const before=new Set(transactions.map(t=>t.id)),allAccounts=await readAccountsWithin(c,owner),accountIds=allAccounts.map(a=>a.id);
 const mappings=ws.mappings.map(m=>({providerAccountId:m.endAccountId,accountId:m.accountId}));
 const outcome=new Map<string,{complete:boolean;reason:Workspace['syncs'][number]['incomplete']|null;count:number}>();
 const payees=new Map<string,{payee:string;description:string}>(),cats=new Map<string,{category:string|null;amountMinor:string}>();
 const quarantine=ws.quarantine.filter(q=>!accounts.some(a=>a.endAccountId===q.endAccountId&&a.complete));
 for(const a of accounts){
  let reason:NonNullable<Workspace['syncs'][number]['incomplete']>['reason']|null=a.bad.length?'invalid_rows':a.complete?null:'page_cap';
  for(const b of a.bad)if(!quarantine.some(q=>q.endAccountId===a.endAccountId&&q.txId===b.id&&q.reason===(b.reason as 'invalid_row')))quarantine.push({endAccountId:a.endAccountId,txId:b.id,reason:b.reason as 'invalid_row'|'bad_amount'|'currency',at:now()});
  const bySource=new Map(sources.filter(s=>s.providerAccountId===a.endAccountId).map(s=>[s.providerTransactionId,s]));
  const batch=a.rows.map(r=>({providerAccountId:a.endAccountId,providerTransactionId:r.id,pendingTransactionId:null,currency:'GBP',signedMinor:r.signedMinor,status:'booked' as const,date:r.date,description:r.description})).filter(e=>{const s=bySource.get(e.providerTransactionId);return !s||!equal(s.last,e);});
  if(transactions.length+batch.filter(e=>!bySource.has(e.providerTransactionId)).length>LEDGER_LIMIT){reason=reason??'capacity';outcome.set(a.endAccountId,{complete:false,reason:{reason:'capacity',count:batch.length,at:now()},count:batch.length});continue;}
  try{
   const result=reconcile({transactions,sources,mappings,batch:{added:batch,modified:[],removed:[],nextCursor:null,complete:true},accountIds,maxRecords:LEDGER_LIMIT});
   const known=new Set(transactions.map(t=>t.id));transactions=result.transactions;sources=result.sources;
   for(const r of a.rows){const l=sources.find(s=>s.providerAccountId===a.endAccountId&&s.providerTransactionId===r.id)?.ledgerId;if(l&&!known.has(l)){payees.set(l,{payee:r.payee,description:r.description});cats.set(l,{category:r.trusted?r.category:null,amountMinor:r.signedMinor});}}
  }catch{reason='conflict';for(const e of batch.slice(0,50))if(!quarantine.some(q=>q.endAccountId===a.endAccountId&&q.txId===e.providerTransactionId&&q.reason==='conflict'))quarantine.push({endAccountId:a.endAccountId,txId:e.providerTransactionId,reason:'conflict',at:now()});}
  outcome.set(a.endAccountId,{complete:reason===null,reason:reason?{reason,count:a.bad.length||batch.length,at:now()}:null,count:a.bad.length});
 }
 const fresh=new Set(transactions.filter(t=>!before.has(t.id)).map(t=>t.id));
 // payee names (only while the row still shows the bank description)
 transactions=transactions.map(t=>{const p=payees.get(t.id);return p&&fresh.has(t.id)&&t.name===p.description.slice(0,80)&&p.payee!==t.name?{...t,name:p.payee}:t;});
 // transfers
 const meta=new Map(ws.accounts.map(a=>[a.id,a]));
 const byLedger=new Map(sources.filter(s=>s.ledgerId).map(s=>[s.ledgerId!,s]));
 const rowsForTransfers:TransferRow[]=[];
 for(const t of transactions){const s=byLedger.get(t.id);if(!s)continue;const m=ws.mappings.find(x=>x.endAccountId===s.providerAccountId);if(!m)continue;const snap=meta.get(m.endAccountId);
  if(!(fresh.has(t.id)||Date.parse(t.date+'T12:00:00Z')>Date.now()-14*86400000))continue;
  rowsForTransfers.push({ledgerId:t.id,endAccountId:m.endAccountId,accountType:m.type,accountName:snap?.name??'',institution:snap?.institution??'',masked:snap?.maskedIdentifier??null,amountMinor:t.amountMinor,date:t.date,text:`${t.name} ${s.last.description}`,isNew:fresh.has(t.id),locked:Boolean(t.manualTag||t.transferId||t.excludeFromReports||t.bankMovement||t.tagId!=='uncategorised')});}
 const classified=classifyTransfers(rowsForTransfers),paired=new Set(classified.pairs.flat());
 transactions=transactions.map(t=>paired.has(t.id)?{...t,excludeFromReports:true}:t);
 const flags=[...ws.flags.filter(f=>transactions.some(t=>t.id===f.ledgerId)&&!paired.has(f.ledgerId)&&!classified.flags.some(g=>g.ledgerId===f.ledgerId)),...classified.flags.map(f=>({...f,at:now()}))].slice(-100);
 transactions=applyAutoTagRules(transactions,(await loadTags(c,owner)).rules,fresh);
 let tagged=0;
 if(ctx.useCategories){const r=await applyEnduteCategories(c,owner,transactions,new Map([...cats].filter(([,v])=>v.category)),ws.settings.categoryMap);transactions=r.rows;tagged=r.tagged;}
 const stamp=now(),syncs=[...ws.syncs];
 for(const a of accounts){
  const o=outcome.get(a.endAccountId)??{complete:false,reason:{reason:'conflict' as const,count:0,at:stamp},count:0},prior=syncs.find(s=>s.endAccountId===a.endAccountId);
  const next={endAccountId:a.endAccountId,checkpoint:o.complete&&a.maxDate?(prior?.checkpoint&&prior.checkpoint>a.maxDate?prior.checkpoint:a.maxDate):prior?.checkpoint??null,lastFullAt:o.complete&&a.full?stamp:prior?.lastFullAt??null,lastRunAt:stamp,lastSuccessAt:o.complete?stamp:prior?.lastSuccessAt??null,incomplete:o.complete?null:(o.reason??{reason:'conflict' as const,count:0,at:stamp}),balance:o.complete&&a.balance?a.balance:prior?.balance??null};
  const i=syncs.findIndex(s=>s.endAccountId===a.endAccountId);if(i<0)syncs.push(next);else syncs[i]=next;
 }
 // balances from /balances, only for clean runs
 for(const a of accounts){
  const o=outcome.get(a.endAccountId);if(!o?.complete||!a.balance)continue;
  const stored=(await c.query('SELECT payload,kind,version FROM accounts WHERE user_id=$1 AND id=$2 FOR UPDATE',[owner,a.accountId])).rows[0];if(!stored)continue;
  const context=(v:number)=>`veloquid:accounts:v1:${owner}:${a.accountId}:${stored.kind}:${v}`,details=open<AccountDetails>(stored.payload,context(stored.version));
  if(details.balanceMinor===a.balance.minor&&details.balanceObservedAt===(a.balance.asOf??undefined))continue;
  details.balanceMinor=a.balance.minor;if(a.balance.asOf&&!Number.isNaN(Date.parse(a.balance.asOf)))details.balanceObservedAt=new Date(a.balance.asOf).toISOString();else delete details.balanceObservedAt;
  await c.query('UPDATE accounts SET payload=$3,version=$4 WHERE user_id=$1 AND id=$2',[owner,a.accountId,JSON.stringify(seal(details,context(stored.version+1))),stored.version+1]);
 }
 await storeLedger(c,owner,ctx.ledger.version,transactions,ctx.ledger.snapshots);
 const data:Workspace={...ws,sources:z.array(sourceSchema).parse(sources),syncs,quarantine:quarantine.slice(-200),flags,combined:null,
  lastRun:{at:stamp,trigger:ctx.trigger,imported:transactions.length-before.size,transfers:classified.pairs.length,ok:[...outcome.values()].every(v=>v.complete),error:null}};
 await captureBalanceSnapshot(c,owner);
 return {data,imported:transactions.length-before.size,transfers:classified.pairs.length,categorised:tagged,flagged:classified.flags.length,incomplete:[...outcome.values()].filter(v=>!v.complete).length};
}

// ---- Confirm ----
export async function confirmCombined(owner:string,session:string,keyValue:unknown,input:unknown){
 const body=confirmInput.parse(input),key=uuid(keyValue),signature=fingerprint({purpose:'endute-combined-confirm',owner,session:sessionDigest(session),body});await configured(owner);
 return forOwner(owner,async c=>{
  await locks(c,owner);
  const prior=(await c.query('SELECT fingerprint,result FROM command_receipts WHERE user_id=$1 AND key=$2',[owner,key])).rows[0];if(prior){if(prior.fingerprint!==signature)throw changed();return prior.result;}
  const row=await loadWorkspace(c,owner),p=row.data.combined;
  if(!p||p.id!==body.previewId||p.digest!==body.digest||p.sessionDigest!==sessionDigest(session)||Date.parse(p.createdAt)<Date.now()-PREVIEW_MINUTES*60000)throw changed();
  const ledger=await loadLedger(c,owner),local=await readAccountsWithin(c,owner);if(ledger.version!==p.ledgerVersion)throw changed();
  const ws:Workspace={...row.data,mappings:[...row.data.mappings],settings:{...row.data.settings,autoRefresh:body.autoRefresh,useCategories:body.useCategories},phase:'active',pause:null};
  const applying:ApplyAccount[]=[];
  for(const a of p.accounts){
   const snap=ws.accounts.find(s=>s.id===a.endAccountId);if(!snap)throw changed();const e=eligibility(snap,ws);if(!e.ok)throw new HttpError(409,e.reason);
   if(ws.mappings.some(m=>m.endAccountId===a.endAccountId))throw changed();
   let accountId=a.accountId;const kind=localKind(a.type);const balanceStored=a.balance?.minor??'0';
   if(a.action==='match'){
    const acc=local.find(x=>x.id===accountId);if(!acc||acc.version!==a.accountVersion||acc.kind!==kind||ws.mappings.some(m=>m.accountId===acc.id))throw changed();await assertAccountUnlinked(c,owner,acc.id);
    const stored=(await c.query('SELECT payload,kind,version FROM accounts WHERE user_id=$1 AND id=$2 FOR UPDATE',[owner,accountId])).rows[0];const context=(v:number)=>`veloquid:accounts:v1:${owner}:${accountId}:${kind}:${v}`,details=open<AccountDetails>(stored.payload,context(stored.version));
    delete details.statementAsOf;if(a.balance&&a.complete){details.balanceMinor=balanceStored;if(a.balance.asOf&&!Number.isNaN(Date.parse(a.balance.asOf)))details.balanceObservedAt=new Date(a.balance.asOf).toISOString();}
    details.ledgerAnchorIds=ledger.transactions.filter(t=>t.account===accountId&&t.affectsBalance).map(t=>t.id);
    await c.query('UPDATE accounts SET payload=$3,version=$4 WHERE user_id=$1 AND id=$2',[owner,accountId,JSON.stringify(seal(details,context(stored.version+1))),stored.version+1]);
   }else{
    accountId=randomUUID();const details:AccountDetails={name:a.name,provider:(snap.institution||'Endute').slice(0,80),currency:'GBP',balanceMinor:balanceStored,included:true,...(a.balance?.asOf&&!Number.isNaN(Date.parse(a.balance.asOf))?{balanceObservedAt:new Date(a.balance.asOf).toISOString()}:{})};
    await c.query('INSERT INTO accounts(id,user_id,kind,payload) VALUES($1,$2,$3,$4)',[accountId,owner,kind,JSON.stringify(seal(details,`veloquid:accounts:v1:${owner}:${accountId}:${kind}:1`))]);
   }
   ws.mappings.push({endAccountId:a.endAccountId,accountId:accountId!,type:a.type,includeFrom:a.includeFrom,sandbox:snap.sandbox});
   const rows=p.rows.filter(r=>r.endAccountId===a.endAccountId).map(r=>({id:r.id,date:r.date,signedMinor:r.amountMinor,description:r.description,payee:r.payee??'',category:r.category,trusted:r.categoryTrusted}));
   applying.push({endAccountId:a.endAccountId,accountId:accountId!,type:a.type,rows,bad:Array.from({length:a.invalid},()=>({id:null,reason:'invalid_row'})),complete:a.complete,balance:a.balance,full:true,maxDate:rows.reduce<string|null>((m,r)=>!m||r.date>m?r.date:m,null)});
  }
  const result=await applyReads({c,owner,ws,ledger,useCategories:body.useCategories,trigger:'import'},applying);
  const version=await saveWorkspace(c,owner,row.version,result.data);
  const dto={accounts:p.accounts.length,imported:result.imported,transfers:result.transfers,categorised:result.categorised,incomplete:result.incomplete,flagged:result.flagged,version};
  await c.query('INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)',[owner,key,signature,JSON.stringify(dto)]);return dto;
 });
}

// ---- Refresh (manual, webhook job, poll) ----
export interface RefreshOptions {trigger:'manual'|'poll'|'webhook';accountIds?:string[];full?:boolean}
export type RefreshResult={skipped:string}|{updated:true;imported:number;transfers:number;incomplete:number;accounts:number};
const BAD_STATUS=new Set(['suspended','expired','error','rejected']);
export const automatic=(t:RefreshOptions['trigger'])=>t!=='manual';
/** Decides which linked accounts an automatic run may read: paused/incomplete/suspended/expired/lapsed ones are skipped. */
export function eligibleForRun(ws:Workspace,opts:RefreshOptions,accountsNow?:EnduteAccount[],connectionsNow?:EnduteConnection[]):{ids:string[];skipped:string|null}{
 if(ws.phase!=='active'||!ws.mappings.length)return {ids:[],skipped:'not_connected'};
 if(automatic(opts.trigger)){
  if(!ws.settings.autoRefresh)return {ids:[],skipped:'auto_refresh_off'};
  if(ws.pause)return {ids:[],skipped:'paused'};
 }
 let maps=ws.mappings.filter(m=>!opts.accountIds?.length||opts.accountIds.includes(m.endAccountId));
 if(automatic(opts.trigger)){
  maps=maps.filter(m=>!ws.syncs.find(s=>s.endAccountId===m.endAccountId)?.incomplete);
  const bad=(id:string)=>{const a=accountsNow?.find(x=>x.id===id);const cs=connectionsNow?.filter(x=>a&&x.institution===a.institution);return Boolean(a&&((a.status&&BAD_STATUS.has(a.status))||(cs?.length&&cs.every(x=>BAD_STATUS.has(x.status)))));};
  maps=maps.filter(m=>!bad(m.endAccountId));
 }
 return {ids:maps.map(m=>m.endAccountId),skipped:maps.length?null:'nothing_to_read'};
}
export function windowFor(ws:Workspace,endAccountId:string,at=new Date()){
 const sync=ws.syncs.find(s=>s.endAccountId===endAccountId),m=ws.mappings.find(x=>x.endAccountId===endAccountId),to=at.toISOString().slice(0,10);
 const dueFull=!sync?.lastFullAt||Date.parse(sync.lastFullAt)<at.getTime()-FULL_EVERY_DAYS*86400000;
 if(dueFull){const floor=addDays(to,-MAX_HISTORY_DAYS);const from=m?.includeFrom&&m.includeFrom>floor?m.includeFrom:floor;return {from,to,full:true,maxPages:FULL_PAGES};}
 return {from:addDays(sync?.checkpoint??to,-OVERLAP_DAYS),to,full:false,maxPages:ROUTINE_PAGES};
}
export function refreshEndute(owner:string,opts:RefreshOptions):Promise<RefreshResult>{return exclusive(owner,()=>refreshNow(owner,opts));}
async function refreshNow(owner:string,opts:RefreshOptions):Promise<RefreshResult>{
 await configured(owner);if(!await ready(owner))return {skipped:'not_ready'};
 const start=await forOwner(owner,async c=>loadWorkspace(c,owner));
 let pre=eligibleForRun(start.data,opts);if(pre.skipped)return {skipped:pre.skipped};
 const api=provider();
 try{
  const [accountsNow,connectionsNow]=await Promise.all([api.accounts(),api.connections()]);
  pre=eligibleForRun(start.data,opts,accountsNow,connectionsNow);if(pre.skipped)return {skipped:pre.skipped};
  const reads:AccountRead[]=[];
  for(const id of pre.ids){const m=start.data.mappings.find(x=>x.endAccountId===id)!;const w=windowFor(start.data,id);const r=await readAccount(api,id,m.type,w,w.maxPages,w.full||opts.full===true);if(r.readError)throw r.readError;reads.push(r);}
  return await forOwner(owner,async c=>{
   await locks(c,owner);const row=await loadWorkspace(c,owner),ws=row.data;
   if(ws.phase!=='active')return {skipped:'not_connected'};
   const dup=await monzoConnected(c,owner);
   const wsNow:Workspace={...ws,connections:connectionsNow.map(connSnapshot).slice(0,100),accounts:accountsNow.slice(0,100).map(a=>snapshotOf(a,directDuplicate(a,dup))),snapshotAt:now(),pause:opts.trigger==='manual'?null:ws.pause,lastPollAt:opts.trigger==='poll'?now():ws.lastPollAt};
   const ledger=await loadLedger(c,owner),applying:ApplyAccount[]=[];
   for(const r of reads){const m=wsNow.mappings.find(x=>x.endAccountId===r.endAccountId);if(!m)continue;applying.push({endAccountId:r.endAccountId,accountId:m.accountId,type:m.type,rows:r.rows,bad:r.bad,complete:Boolean(r.read?.complete)&&r.bad.length===0,balance:r.balance,full:r.full,maxDate:r.rows.reduce<string|null>((x,y)=>!x||y.date>x?y.date:x,null)});}
   if(!applying.length)return {skipped:'nothing_to_read'};
   const result=await applyReads({c,owner,ws:wsNow,ledger,useCategories:wsNow.settings.useCategories,trigger:opts.trigger},applying);
   await saveWorkspace(c,owner,row.version,result.data);
   return {updated:true as const,imported:result.imported,transfers:result.transfers,incomplete:result.incomplete,accounts:applying.length};
  });
 }catch(e){await recordFailure(owner,e,opts.trigger).catch(()=>{});throw e;}
}
/** Reads /connections + /accounts and refreshes the snapshot only (webhook connection.status.changed, consent dates). */
export function refreshSnapshot(owner:string){return exclusive(owner,async()=>{
 await configured(owner);if(!await ready(owner))return;const api=provider();
 try{const [accounts,connections]=await Promise.all([api.accounts(),api.connections()]);
  await forOwner(owner,async c=>{await locks(c,owner);const row=await loadWorkspace(c,owner),dup=await monzoConnected(c,owner);await saveWorkspace(c,owner,row.version,{...row.data,connections:connections.map(connSnapshot).slice(0,100),accounts:accounts.slice(0,100).map(a=>snapshotOf(a,directDuplicate(a,dup))),snapshotAt:now()});});
 }catch(e){await recordFailure(owner,e,'webhook').catch(()=>{});throw e;}
});}

// ---- Settings and disconnect ----
const settingsInput=z.object({autoRefresh:z.boolean().optional(),useCategories:z.boolean().optional(),allowSandbox:z.boolean().optional(),categoryMap:z.record(z.string().trim().min(1).max(60),z.string().trim().max(40)).refine(o=>Object.keys(o).length<=40).optional()}).strict();
export async function updateSettings(owner:string,input:unknown){
 const body=settingsInput.parse(input);await configured(owner);
 return forOwner(owner,async c=>{await locks(c,owner);const row=await loadWorkspace(c,owner);
  if(body.allowSandbox!==undefined&&body.allowSandbox!==row.data.settings.allowSandbox&&row.data.mappings.length>0)throw new HttpError(409,'Sandbox mode cannot change once accounts are linked.');
  const data={...row.data,settings:{...row.data.settings,...body}};return {version:await saveWorkspace(c,owner,row.version,data),settings:data.settings};});
}
export async function disconnectEndute(owner:string){
 await configured(owner);
 return forOwner(owner,async c=>{await locks(c,owner);const row=await loadWorkspace(c,owner);return {version:await saveWorkspace(c,owner,row.version,{...row.data,phase:'disconnected',combined:null}),kept:row.data.mappings.length};});
}
