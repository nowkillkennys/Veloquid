import {applyAutoTagRules} from '@/lib/domain/auto-tags';
import {loadTags} from '../tags';
import {applyMonzoCategories,applyMonzoPayees} from './categories';
import {presentMonzoTransactions} from './presentation';
import {potMovement,decoratePotPosting} from '@/lib/domain/monzo-presentation';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {forOwner} from '../db';
import {HttpError,uuid} from '../http';
import {open,seal,fingerprint} from '../encryption';
import {readAccountsWithin} from '../accounts';
import {loadLedger,storeLedger} from '../ledger-storage';
import {captureBalanceSnapshot} from '../balance-snapshots';
import type {AccountDetails} from '@/lib/domain/accounts';
import {reconcile} from '../banking/reconcile';
import {assertAccountUnlinked} from '../banking/service';
import {bankLock} from '../banking/runtime-storage';
import {MonzoClient} from './client';
import {monzoConfiguration} from './configuration';
import {monzoLifecycle,sessionDigest} from './oauth';
import {loadMonzoState,saveMonzoState,listMonzoStates,monzoLock,connectionView} from './storage';
import {combinedSelectionSchema,sourceSchema,MonzoError,type Connection,type MonzoTransaction} from './types';
const now=()=>new Date().toISOString();
const fail=()=>new HttpError(409,'Monzo data or saved records changed. Review the combined import again.');
const stageInput=z.object({id:z.string().uuid(),version:z.number().int().positive(),days:z.number().int().min(1).max(90).default(30),selections:z.array(combinedSelectionSchema).min(1).max(20)}).strict();
const confirmInput=z.object({id:z.string().uuid(),version:z.number().int().positive(),previewId:z.string().uuid(),digest:z.string().regex(/^[a-f0-9]{64}$/),acknowledgeCombined:z.literal(true),autoRefresh:z.boolean(),applyCategoriesToExisting:z.boolean().optional(),rows:z.array(z.object({rowId:z.string().uuid(),excludeFromReports:z.boolean()}).strict()).max(1000)}).strict();
async function configured(owner:string){if((await monzoConfiguration()).ownerId!==owner)throw new HttpError(403,'Monzo belongs to another workspace');}
async function locks(c:PoolClient,owner:string){for(const prefix of ['accounts:','planning:'])await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[prefix+owner]);await bankLock(c,owner);await monzoLock(c,owner);}
async function current(c:PoolClient,owner:string,id:string,version?:number){const row=await loadMonzoState(c,owner,id,'connection');if(!row||row.data.phase!=='connected'||row.data.lease||(version!==undefined&&row.version!==version))throw fail();return row;}
const external=(tx:MonzoTransaction)=>({providerAccountId:tx.accountId,providerTransactionId:tx.id,currency:tx.currency,signedMinor:tx.amountMinor,status:'booked' as const,date:tx.date,description:tx.description});
export async function stageCombined(owner:string,session:string,input:unknown){
 const body=stageInput.parse(input);await configured(owner);if(new Set(body.selections.map(s=>s.choiceId)).size!==body.selections.length)throw fail();
 const initial=await forOwner(owner,async c=>{const row=await current(c,owner,body.id,body.version),accounts=await readAccountsWithin(c,owner),ledger=await loadLedger(c,owner);const selections=body.selections.map(selection=>{
  const choice=row.data.choices.find(r=>r.choiceId===selection.choiceId),mapping=row.data.mappings.find(r=>r.choiceId===selection.choiceId);if(!choice||choice.disabled||choice.kind==='unknown'||choice.currency!=='GBP'||(mapping&&mapping.accountId!==selection.accountId))throw fail();
  if(selection.accountId){const account=accounts.find(a=>a.id===selection.accountId);if(!account||account.version!==selection.accountVersion||account.kind!==(choice.kind==='current'?'current':'savings'))throw fail();}else if(selection.accountVersion!==null)throw fail();
  if(choice.parentChoiceId&&!row.data.mappings.some(m=>m.choiceId===choice.parentChoiceId)&&!body.selections.some(s=>s.choiceId===choice.parentChoiceId))throw new HttpError(409,'Select the parent current account with its pots');
  return {choice,selection};});return {selections,ledgerVersion:ledger.version};});
 const provider=new MonzoClient(monzoConfiguration),to=now(),range={from:new Date(Date.parse(to)-body.days*86400000).toISOString(),to};
 await monzoLifecycle().access(owner,body.id,async(token,signal)=>{
  const remoteAccounts=await provider.accounts(token,signal),parents=new Set(initial.selections.map(r=>r.choice.parentProviderId??r.choice.providerId)),balances=new Map(),pots=new Map();
  for(const parent of parents){if(!remoteAccounts.some(a=>a.id===parent&&a.kind==='current'&&!a.closed))throw fail();balances.set(parent,await provider.balance(token,parent,signal));pots.set(parent,await provider.pots(token,parent,signal));}
  const accounts=initial.selections.map(entry=>{const choice=entry.choice;if(choice.kind==='current'){const balance=balances.get(choice.providerId);if(balance.currency!=='GBP')throw fail();return {...entry,choice:{...choice,...balance}};}
   const pot=pots.get(choice.parentProviderId)?.find((p:{id:string})=>p.id===choice.providerId);if(!pot||pot.deleted||pot.parentId!==choice.parentProviderId||pot.currency!=='GBP'||BigInt(pot.availableMinor)<0n)throw fail();return {...entry,choice:{...choice,availableMinor:pot.availableMinor,observedAt:pot.observedAt}};});
  const rows:(MonzoTransaction&{reviewId:string})[]=[];
  for(const entry of accounts.filter(r=>r.choice.kind==='current')){let cursor:string|null=null,complete=false;const seen=new Map<string,string>();for(let page=0;page<10;page++){
   const result=await provider.transactions(token,entry.choice.providerId,range,cursor,signal);let progress=0;
   for(const tx of result.rows){const hash=fingerprint(tx),prior=seen.get(tx.id);if(prior){if(prior!==hash)throw fail();continue;}seen.set(tx.id,hash);const movement=potMovement(tx,pots.get(entry.choice.providerId).map((p:{id:string;parentId:string;name:string})=>({id:p.id,parentId:p.parentId,name:p.name})));rows.push({...tx,...(movement?{potTransfer:{name:movement.potName}}:{}),reviewId:randomUUID()});progress++;if(rows.length>1000)throw new HttpError(409,'Too much history. Select a smaller date range.');}
   if(result.complete){complete=true;break;}if(!result.nextCursor||result.nextCursor===cursor||!progress)throw fail();cursor=result.nextCursor;
  }if(!complete)throw new HttpError(409,'History is incomplete. Select a smaller date range.');}
  return {accounts,rows};
 },body.version,false,(data,result)=>{const previewId=randomUUID(),createdAt=now(),digest=fingerprint({purpose:'monzo-combined-v1',owner,session:sessionDigest(session),previewId,createdAt,...result,ledgerVersion:initial.ledgerVersion});return {...data,preview:null,combined:{id:previewId,digest,sessionDigest:sessionDigest(session),createdAt,ledgerVersion:initial.ledgerVersion,days:body.days,...result}};});
 return combinedView(owner,session,body.id);
}
export async function combinedView(owner:string,session:string,id:string){return forOwner(owner,async c=>{const row=await current(c,owner,id),p=row.data.combined;if(!p||p.sessionDigest!==sessionDigest(session))throw fail();const ledger=await loadLedger(c,owner);return {connection:connectionView(id,row.version,row.data),previewId:p.id,digest:p.digest,days:p.days,accounts:p.accounts.map(r=>({choiceId:r.choice.choiceId,parentChoiceId:r.choice.parentChoiceId,accountId:r.selection.accountId,name:r.selection.name,kind:r.choice.kind,availableMinor:r.choice.availableMinor,observedAt:r.choice.observedAt,newAccount:!r.selection.accountId})),rows:p.rows.map(tx=>({rowId:tx.reviewId,date:tx.date,description:tx.potTransfer?`${BigInt(tx.amountMinor)<0n?'To pot':'From pot'} · ${tx.potTransfer.name}`:tx.description,amountMinor:tx.amountMinor,status:tx.status,needsClassification:tx.reportSafe!==true&&!tx.potTransfer,excludeFromReports:ledger.transactions.find(t=>t.id===row.data.sources.find(s=>s.providerAccountId===tx.accountId&&s.providerTransactionId===tx.id)?.ledgerId)?.excludeFromReports??Boolean(tx.potTransfer)}))};});}
export async function confirmCombined(owner:string,session:string,keyValue:unknown,input:unknown){
 const body=confirmInput.parse(input),key=uuid(keyValue),signature=fingerprint({purpose:'monzo-combined-confirm',owner,session:sessionDigest(session),body});await configured(owner);
 return forOwner(owner,async c=>{
  await locks(c,owner);const prior=(await c.query('SELECT fingerprint,result FROM command_receipts WHERE user_id=$1 AND key=$2',[owner,key])).rows[0];if(prior){if(prior.fingerprint!==signature)throw fail();return prior.result;}
  const row=await current(c,owner,body.id,body.version),data=structuredClone(row.data),p=data.combined;if(!p||p.id!==body.previewId||p.digest!==body.digest||p.sessionDigest!==sessionDigest(session)||Date.parse(p.createdAt)<Date.now()-900000)throw fail();
  const local=await readAccountsWithin(c,owner),ledger=await loadLedger(c,owner);if(ledger.version!==p.ledgerVersion)throw fail();
  const others=(await listMonzoStates(c,owner,'connection')).filter(r=>r.id!==body.id&&!['disconnected','revocation_uncertain'].includes(r.data.phase));
  const selected=[...p.accounts].sort((a,b)=>Number(Boolean(a.choice.parentChoiceId))-Number(Boolean(b.choice.parentChoiceId)));
  for(const {choice,selection} of selected){
   if(selection.accountId){const account=local.find(a=>a.id===selection.accountId);if(!account||account.version!==selection.accountVersion||account.kind!==(choice.kind==='current'?'current':'savings'))throw fail();await assertAccountUnlinked(c,owner,account.id);await (await import('../endute/guard')).assertEnduteAccountUnlinked(c,owner,account.id);if(others.some(r=>r.data.mappings.some(m=>m.accountId===account.id)))throw fail();}
   const priorMapping=data.mappings.find(m=>m.choiceId===choice.choiceId);if(priorMapping&&priorMapping.accountId!==selection.accountId)throw fail();
   const parent=choice.parentChoiceId?data.mappings.find(m=>m.choiceId===choice.parentChoiceId):null;if(choice.parentChoiceId&&!parent)throw fail();
   let accountId=selection.accountId;const kind=choice.kind==='current'?'current':'savings';
   if(!accountId){accountId=randomUUID();const details:AccountDetails={name:selection.name,provider:'Monzo',currency:'GBP',balanceMinor:choice.availableMinor,included:true,balanceType:'available',balanceObservedAt:choice.observedAt,...(parent?{parentAccountId:parent.accountId}:{})};await c.query('INSERT INTO accounts(id,user_id,kind,payload) VALUES($1,$2,$3,$4)',[accountId,owner,kind,JSON.stringify(seal(details,`veloquid:accounts:v1:${owner}:${accountId}:${kind}:1`))]);}
   else{const stored=(await c.query('SELECT payload,kind,version FROM accounts WHERE user_id=$1 AND id=$2 FOR UPDATE',[owner,accountId])).rows[0];const context=(v:number)=>`veloquid:accounts:v1:${owner}:${accountId}:${kind}:${v}`,details=open<AccountDetails>(stored.payload,context(stored.version));delete details.statementAsOf;details.balanceMinor=choice.availableMinor;details.balanceType='available';details.balanceObservedAt=choice.observedAt;details.ledgerAnchorIds=ledger.transactions.filter(t=>t.account===accountId&&t.affectsBalance).map(t=>t.id);if(parent)details.parentAccountId=parent.accountId;await c.query('UPDATE accounts SET payload=$3,version=$4 WHERE user_id=$1 AND id=$2',[owner,accountId,JSON.stringify(seal(details,context(stored.version+1))),stored.version+1]);}
   if(!priorMapping){if(data.mappings.some(m=>m.accountId===accountId))throw fail();data.mappings.push({choiceId:choice.choiceId,accountId,parentAccountId:parent?.accountId??null});}
   const original=data.choices.findIndex(r=>r.choiceId===choice.choiceId);if(original<0)throw fail();data.choices[original]=choice;
  }
  if(new Set(body.rows.map(r=>r.rowId)).size!==body.rows.length)throw fail();const selectedRows=body.rows.map(selection=>{const tx=p.rows.find(r=>r.reviewId===selection.rowId);if(!tx||tx.status!=='booked')throw fail();return {tx,selection};});
  const allAccounts=await readAccountsWithin(c,owner);let result;try{result=reconcile({transactions:ledger.transactions,sources:data.sources,mappings:data.mappings.map(m=>({providerAccountId:data.choices.find(r=>r.choiceId===m.choiceId)!.providerId,accountId:m.accountId})),batch:{added:selectedRows.map(r=>external(r.tx)),modified:[],removed:[],nextCursor:null,complete:true},accountIds:allAccounts.map(a=>a.id),maxRecords:1000});}catch{throw new HttpError(409,'Saved history conflicts with this import. Review the affected records.');}
  for(const {tx,selection} of selectedRows){const source=result.sources.find(r=>r.providerAccountId===tx.accountId&&r.providerTransactionId===tx.id),posting=result.transactions.find(t=>t.id===source?.ledgerId);if(posting){posting.excludeFromReports=selection.excludeFromReports;if(tx.potTransfer)Object.assign(posting,decoratePotPosting(posting,tx.description,{potName:tx.potTransfer.name,name:`${BigInt(tx.amountMinor)<0n?'To pot':'From pot'} · ${tx.potTransfer.name}`.slice(0,80)}));}}
  for(const tx of p.rows.filter(tx=>tx.status==='booked'&&!selectedRows.some(r=>r.tx.reviewId===tx.reviewId))){if(!result.sources.some(s=>s.providerAccountId===tx.accountId&&s.providerTransactionId===tx.id))result.sources.push({providerAccountId:tx.accountId,providerTransactionId:tx.id,ledgerId:null,status:'removed',last:external(tx)});}
  if(result.transactions.length+result.sources.length>1000)throw new HttpError(409,'History capacity reached. Select a smaller range.');
  const payees=new Map<string,{payee?:string;description:string}>();
  for(const tx of p.rows){if(tx.status!=='booked'||!tx.payee||tx.potTransfer)continue;const ledgerId=result.sources.find(s=>s.providerAccountId===tx.accountId&&s.providerTransactionId===tx.id)?.ledgerId;if(ledgerId&&(body.applyCategoriesToExisting||!ledger.transactions.some(old=>old.id===ledgerId)))payees.set(ledgerId,{payee:tx.payee,description:tx.description});}
  const named=applyMonzoPayees(result.transactions,payees);result.transactions=named.rows;
  // Documented top-ups (is_load, positive) are the user's own money moving in: not income or spending.
  const loads=new Set(p.rows.filter(tx=>tx.status==='booked'&&tx.isLoad).map(tx=>result.sources.find(s=>s.providerAccountId===tx.accountId&&s.providerTransactionId===tx.id)?.ledgerId).filter((id):id is string=>Boolean(id)&&(body.applyCategoriesToExisting||!ledger.transactions.some(old=>old.id===id))));
  result.transactions=result.transactions.map(t=>loads.has(t.id)&&!t.excludeFromReports?{...t,excludeFromReports:true}:t);
  result.transactions=applyAutoTagRules(result.transactions,(await loadTags(c,owner)).rules,new Set(result.transactions.filter(t=>!ledger.transactions.some(old=>old.id===t.id)).map(t=>t.id)));
  // Monzo categories: new rows always; existing saved rows only on explicit request.
  const categories=new Map<string,{category?:string;amountMinor:string}>();
  for(const tx of p.rows){if(tx.status!=='booked')continue;const ledgerId=result.sources.find(s=>s.providerAccountId===tx.accountId&&s.providerTransactionId===tx.id)?.ledgerId;if(!ledgerId)continue;const isNew=!ledger.transactions.some(old=>old.id===ledgerId);if(isNew||body.applyCategoriesToExisting)categories.set(ledgerId,{category:tx.category,amountMinor:tx.amountMinor});}
  const potIds=new Set((await presentMonzoTransactions(c,owner,result.transactions)).filter(t=>t.bankMovement).map(t=>t.id));
  const categorised=await applyMonzoCategories(c,owner,result.transactions,categories,potIds);result.transactions=categorised.rows;
  await storeLedger(c,owner,ledger.version,result.transactions,ledger.snapshots);data.sources=z.array(sourceSchema).parse(result.sources);data.combined=null;data.preview=null;const stamp=now();data.sync={enabled:body.autoRefresh,choiceIds:p.accounts.map(r=>r.choice.choiceId),days:p.days,lastSuccessAt:stamp,lastAttemptAt:row.data.sync?.lastAttemptAt??null,nextAttemptAt:new Date(Date.now()+900000).toISOString(),error:null,baselines:allAccounts.filter(a=>p.accounts.some(r=>data.mappings.find(m=>m.choiceId===r.choice.choiceId)?.accountId===a.id)).map(a=>({accountId:a.id,version:a.version}))};data.updatedAt=stamp;const version=await saveMonzoState(c,owner,body.id,'connection',row.version,data);await captureBalanceSnapshot(c,owner);
  const resultDto={connection:connectionView(body.id,version,data),accounts:p.accounts.length,imported:result.transactions.length-ledger.transactions.length,categorised:categorised.tagged,named:named.renamed};await c.query('INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)',[owner,key,signature,JSON.stringify(resultDto)]);return resultDto;
 });
}
// webhook=true: an automatic refresh prompted by a Monzo webhook. It honours the
// auto-sync setting and paused states but not the 15-minute schedule; the
// 30-second minimum between attempts still applies.
export async function refreshCombined(owner:string,session:string,id:string,automatic:boolean,categoriseExisting=false,webhook=false){
 if(automatic&&categoriseExisting)throw new HttpError(400,'Categorising existing entries needs an explicit request');
 uuid(id);await configured(owner);
 const claim=await forOwner(owner,async c=>{await locks(c,owner);const row=await current(c,owner,id),sync=row.data.sync;if(!sync||!sync.choiceIds.length)throw new HttpError(409,'Confirm the combined import before refreshing');if(automatic&&(!sync.enabled||sync.error==='review_required'||sync.error==='permission'||(!webhook&&sync.nextAttemptAt&&Date.parse(sync.nextAttemptAt)>Date.now())))return {skipped:true as const};if(sync.error&&['rate_limit','provider_unavailable'].includes(sync.error)&&sync.nextAttemptAt&&Date.parse(sync.nextAttemptAt)>Date.now())return {skipped:true as const,retryAt:sync.nextAttemptAt};if(sync.lastAttemptAt&&Date.parse(sync.lastAttemptAt)>Date.now()-30000) return {skipped:true as const};
  const accounts=await readAccountsWithin(c,owner);if(sync.baselines.some(b=>!accounts.some(a=>a.id===b.accountId&&a.version===b.version))){const data={...row.data,sync:{...sync,error:'review_required' as const,nextAttemptAt:null}};await saveMonzoState(c,owner,id,'connection',row.version,data);return {skipped:true as const,needsReview:true};}
  const selections=sync.choiceIds.map(choiceId=>{const mapping=row.data.mappings.find(m=>m.choiceId===choiceId),account=accounts.find(a=>a.id===mapping?.accountId);if(!mapping||!account)throw fail();return {choiceId,accountId:account.id,accountVersion:account.version,name:account.name};});
  const data={...row.data,sync:{...sync,lastAttemptAt:now(),nextAttemptAt:new Date(Date.now()+900000).toISOString()}};const version=await saveMonzoState(c,owner,id,'connection',row.version,data);return {skipped:false as const,version,selections,days:sync.days,enabled:sync.enabled,generation:row.data.generation};
 });if(claim.skipped)return claim;
 try{
  const preview=await stageCombined(owner,session,{id,version:claim.version,days:claim.days,selections:claim.selections});
  const needsReview=await forOwner(owner,async c=>{await locks(c,owner);const row=await current(c,owner,id,preview.connection.version);if(!row.data.combined||!row.data.sync)throw fail();if(automatic&&!row.data.sync.enabled)return {cancelled:true,enabled:false};if(!row.data.combined.rows.some(tx=>tx.status==='review'||(tx.status==='booked'&&tx.reportSafe!==true&&!tx.potTransfer&&!row.data.sources.some(s=>s.providerAccountId===tx.accountId&&s.providerTransactionId===tx.id))))return {cancelled:false,enabled:row.data.sync.enabled,needsReview:false};await saveMonzoState(c,owner,id,'connection',row.version,{...row.data,sync:{...row.data.sync,error:'review_required',nextAttemptAt:null}});return {cancelled:false,enabled:row.data.sync.enabled,needsReview:true};});
  if(needsReview.cancelled)return {skipped:true};
  if(needsReview.needsReview)return {updated:false,needsReview:true};
  const result=await confirmCombined(owner,session,randomUUID(),{id,version:preview.connection.version,previewId:preview.previewId,digest:preview.digest,autoRefresh:needsReview.enabled,...(categoriseExisting?{applyCategoriesToExisting:true}:{}),acknowledgeCombined:true,rows:preview.rows.filter(r=>r.status==='booked').map(r=>({rowId:r.rowId,excludeFromReports:r.excludeFromReports}))});return {...result,updated:true};
 }catch(error){await forOwner(owner,async c=>{await locks(c,owner);const row=await loadMonzoState(c,owner,id,'connection');if(!row?.data.sync||row.data.phase!=='connected'||row.data.generation!==claim.generation)return;const code=error instanceof HttpError&&error.status===409?'review_required':error instanceof MonzoError&&error.code==='RATE_LIMITED'?'rate_limit':error instanceof MonzoError&&['PERMISSION_REQUIRED','REAUTHENTICATE'].includes(error.code)?'permission':'provider_unavailable';await saveMonzoState(c,owner,id,'connection',row.version,{...row.data,sync:{...row.data.sync,error:code,nextAttemptAt:code==='review_required'?null:new Date(Date.now()+1800000).toISOString()}});});throw error;}
}
export async function setCombinedAutoRefresh(owner:string,id:string,enabled:boolean){await configured(owner);return forOwner(owner,async c=>{await locks(c,owner);const row=await loadMonzoState(c,owner,id,'connection');if(!row||row.data.phase!=='connected'||!row.data.sync)throw fail();const data={...row.data,sync:{...row.data.sync,enabled}};return connectionView(id,await saveMonzoState(c,owner,id,'connection',row.version,data),data);});}
