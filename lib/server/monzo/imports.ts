import {applyAutoTagRules} from '@/lib/domain/auto-tags';
import {loadTags} from '../tags';
import {applyMonzoCategories,applyMonzoPayees} from './categories';
import {presentMonzoTransactions} from './presentation';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {forOwner} from '../db';
import {HttpError,uuid} from '../http';
import {seal,open,fingerprint} from '../encryption';
import {readAccountsWithin} from '../accounts';
import {loadLedger,storeLedger} from '../ledger-storage';
import {captureBalanceSnapshot} from '../balance-snapshots';
import type {AccountDetails} from '@/lib/domain/accounts';
import {reconcile} from '../banking/reconcile';
import type {ExternalTransaction} from '../banking/contracts';
import {assertAccountUnlinked} from '../banking/service';
import {MonzoClient} from './client';
import {monzoConfiguration} from './configuration';
import {monzoLifecycle,sessionDigest} from './oauth';
import {loadMonzoState,saveMonzoState,listMonzoStates,monzoLock,monzoSchemaReady,connectionView} from './storage';
import {sourceSchema,type Connection,type MonzoTransaction,type MonzoRange} from './types';
const identity={id:z.string().uuid(),version:z.number().int().positive()};
const discoveryInput=z.object(identity).strict();
const reviewInput=z.object({...identity,days:z.number().int().min(1).max(90).default(30),choices:z.array(z.string().uuid()).min(1).max(20)}).strict();
const mapInput=z.object({action:z.literal('map'),...identity,acknowledgeCombined:z.literal(true),choices:z.array(z.object({choiceId:z.string().uuid(),accountId:z.string().uuid().nullable(),accountVersion:z.number().int().positive().nullable(),name:z.string().trim().min(1).max(80)}).strict()).min(1).max(20)}).strict();
const historyInput=z.object({action:z.literal('history'),...identity,previewId:z.string().uuid(),digest:z.string().regex(/^[a-f0-9]{64}$/),acknowledgeCombined:z.literal(true),rows:z.array(z.object({rowId:z.string().uuid(),excludeFromReports:z.boolean()}).strict()).min(1).max(1000)}).strict();
const balanceInput=z.object({...identity,choiceId:z.string().uuid(),accountVersion:z.number().int().positive(),observedAt:z.string().datetime({offset:true}),acknowledgeAvailable:z.literal(true)}).strict();
const fail=()=>new HttpError(409,'Monzo review changed. Reload and review again.');
const now=()=>new Date().toISOString();
async function configured(owner:string){if((await monzoConfiguration()).ownerId!==owner)throw new HttpError(403,'Monzo is configured for another workspace');}
async function current(c:PoolClient,owner:string,id:string,version?:number){const row=await loadMonzoState(c,owner,id,'connection');if(!row||row.data.phase!=='connected'||row.data.lease||(version!==undefined&&row.version!==version))throw fail();return row;}
function safeChoices(data:Connection){return data.choices.map(({providerId:_,parentProviderId:__,...choice})=>({...choice,accountId:data.mappings.find(m=>m.choiceId===choice.choiceId)?.accountId??null}));}
async function discoveryView(owner:string,id:string){return forOwner(owner,async c=>{const row=await loadMonzoState(c,owner,id,'connection');if(!row)throw fail();return {connection:connectionView(id,row.version,row.data),choices:safeChoices(row.data),accounts:await readAccountsWithin(c,owner)};});}
export async function discoverMonzo(owner:string,id:string,version:number){
 discoveryInput.parse({id,version});await configured(owner);const provider=new MonzoClient(monzoConfiguration);
 await monzoLifecycle().access(owner,id,async(token,signal)=>{
  const accounts=await provider.accounts(token,signal),rows:Connection['choices']=[];
  for(const account of accounts){
   if(account.kind!=='current'||account.closed){rows.push({choiceId:randomUUID(),parentChoiceId:null,providerId:account.id,parentProviderId:null,name:account.name,kind:'unknown',availableMinor:'0',currency:'GBP',observedAt:now(),disabled:true});continue;}
   const balance=await provider.balance(token,account.id,signal),main=randomUUID();rows.push({choiceId:main,parentChoiceId:null,providerId:account.id,parentProviderId:null,name:account.name,kind:'current',...balance,disabled:balance.currency!=='GBP'});
   const pots=await provider.pots(token,account.id,signal);for(const pot of pots){if(pot.parentId!==account.id)throw fail();rows.push({choiceId:randomUUID(),parentChoiceId:main,providerId:pot.id,parentProviderId:account.id,name:pot.name,kind:'pot',availableMinor:pot.availableMinor,currency:pot.currency,observedAt:pot.observedAt,disabled:pot.deleted||pot.currency!=='GBP'||BigInt(pot.availableMinor)<0n});}
   if(rows.length>200)throw new HttpError(409,'Too many Monzo accounts to review safely');
  }
  return rows;
 },version,false,(data,rows)=>{
  const choices=rows.map(row=>({...row,choiceId:data.choices.find(old=>old.providerId===row.providerId)?.choiceId??row.choiceId}));
  for(const row of choices)row.parentChoiceId=row.parentProviderId?choices.find(parent=>parent.providerId===row.parentProviderId)?.choiceId??null:null;
  for(const old of data.choices)if(!choices.some(row=>row.providerId===old.providerId))choices.push({...old,disabled:true});
  return {...data,choices,preview:null};
 });return discoveryView(owner,id);
}
export async function assertMonzoAccountUnlinked(c:PoolClient,owner:string,accountId:string){
 if(!await monzoSchemaReady(c))return;await monzoLock(c,owner);
 const connections=await listMonzoStates(c,owner,'connection');if(connections.some(row=>!['disconnected','revocation_uncertain'].includes(row.data.phase)&&row.data.mappings.some(m=>m.accountId===accountId)))throw new HttpError(409,'Disconnect the Monzo feed before removing or changing this account type.');
}
async function locks(c:PoolClient,owner:string){for(const prefix of ['accounts:','planning:'])await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[prefix+owner]);}
async function command<T>(owner:string,keyValue:unknown,input:unknown,work:(c:PoolClient)=>Promise<T>){
 const key=uuid(keyValue),signature=fingerprint({purpose:'monzo-command-v1',owner,input});await configured(owner);
 return forOwner(owner,async c=>{await locks(c,owner);const prior=(await c.query('SELECT fingerprint,result FROM command_receipts WHERE user_id=$1 AND key=$2',[owner,key])).rows[0];if(prior){if(prior.fingerprint!==signature)throw fail();return prior.result as T;}const result=await work(c);await c.query('INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)',[owner,key,signature,JSON.stringify(result)]);return result;});
}
export async function importMonzo(owner:string,key:unknown,input:unknown,session=''){
 const body=z.union([mapInput,historyInput]).parse(input);
 return command(owner,key,{body,sessionDigest:sessionDigest(session)},async c=>{
  // Global order: accounts, planning, aggregator (if configured), Monzo.
  if(body.action==='map')for(const choice of body.choices)if(choice.accountId)await assertAccountUnlinked(c,owner,choice.accountId);
  await monzoLock(c,owner);const row=await current(c,owner,body.id,body.version),data=structuredClone(row.data),accounts=await readAccountsWithin(c,owner);
  if(body.action==='map'){
   if(new Set(body.choices.map(r=>r.choiceId)).size!==body.choices.length)throw fail();
   const selections=[...body.choices].sort((a,b)=>Number(Boolean(data.choices.find(r=>r.choiceId===a.choiceId)?.parentChoiceId))-Number(Boolean(data.choices.find(r=>r.choiceId===b.choiceId)?.parentChoiceId)));
   for(const selection of selections){
    const choice=data.choices.find(r=>r.choiceId===selection.choiceId);if(!choice||choice.disabled||choice.currency!=='GBP'||choice.kind==='unknown'||data.mappings.some(m=>m.choiceId===choice.choiceId))throw fail();
    const parent=choice.parentChoiceId?data.mappings.find(m=>m.choiceId===choice.parentChoiceId):null;if(choice.parentChoiceId&&!parent)throw new HttpError(409,'Map the current account before its pots');
    let accountId=selection.accountId;const kind=choice.kind==='current'?'current':'savings';
    if(accountId){const account=accounts.find(a=>a.id===accountId);if(!account||account.kind!==kind||account.version!==selection.accountVersion)throw fail();await assertMonzoAccountUnlinked(c,owner,accountId);await (await import('../endute/guard')).assertEnduteAccountUnlinked(c,owner,accountId);if(data.mappings.some(m=>m.accountId===accountId))throw fail();}
    else{
     if(selection.accountVersion!==null)throw fail();accountId=randomUUID();const details:AccountDetails={name:selection.name,provider:'Monzo',currency:'GBP',balanceMinor:'0',included:true,...(parent?{parentAccountId:parent.accountId}:{})};
     await c.query('INSERT INTO accounts(id,user_id,kind,payload) VALUES($1,$2,$3,$4)',[accountId,owner,kind,JSON.stringify(seal(details,`veloquid:accounts:v1:${owner}:${accountId}:${kind}:1`))]);
    }
    if(parent&&selection.accountId){const account=accounts.find(a=>a.id===accountId)!;const stored=(await c.query('SELECT payload FROM accounts WHERE user_id=$1 AND id=$2',[owner,accountId])).rows[0];const details=open<AccountDetails>(stored.payload,`veloquid:accounts:v1:${owner}:${accountId}:${kind}:${account.version}`);await c.query('UPDATE accounts SET payload=$3,version=$4 WHERE user_id=$1 AND id=$2',[owner,accountId,JSON.stringify(seal({...details,parentAccountId:parent.accountId},`veloquid:accounts:v1:${owner}:${accountId}:${kind}:${account.version+1}`)),account.version+1]);}
    data.mappings.push({choiceId:choice.choiceId,accountId,parentAccountId:parent?.accountId??null});
   }
   data.preview=null;data.updatedAt=now();const version=await saveMonzoState(c,owner,body.id,'connection',row.version,data);await captureBalanceSnapshot(c,owner);return {connection:connectionView(body.id,version,data),mapped:selections.length,imported:0};
  }
  const preview=data.preview;if(!preview||preview.id!==body.previewId||preview.digest!==body.digest||preview.sessionDigest!==sessionDigest(session)||Date.parse(preview.createdAt)<Date.now()-900000)throw fail();
  const ledger=await loadLedger(c,owner);if(ledger.version!==preview.ledgerVersion||preview.accounts.some(expected=>!accounts.some(a=>a.id===expected.accountId&&a.version===expected.version)))throw fail();
  if(new Set(body.rows.map(r=>r.rowId)).size!==body.rows.length)throw fail();
  const selected=body.rows.map(selection=>{const tx=preview.rows.find(r=>r.reviewId===selection.rowId);if(!tx||tx.status!=='booked')throw fail();return {selection,tx};});
  const external=(tx:MonzoTransaction):ExternalTransaction=>({providerAccountId:tx.accountId,providerTransactionId:tx.id,currency:tx.currency,signedMinor:tx.amountMinor,status:'booked',date:tx.date,description:tx.description});
  const mappings=data.mappings.map(m=>({providerAccountId:data.choices.find(r=>r.choiceId===m.choiceId)!.providerId,accountId:m.accountId}));
  let result;try{result=reconcile({transactions:ledger.transactions,sources:data.sources,mappings,batch:{added:selected.map(r=>external(r.tx)),modified:[],removed:[],nextCursor:null,complete:true},accountIds:accounts.map(a=>a.id),maxRecords:1000});}catch{throw new HttpError(409,'History conflicts with saved records. Review existing entries before importing.');}
  if(result.sources.length+result.transactions.length>1000)throw new HttpError(409,'History capacity reached. Choose a smaller range.');
  for(const {selection,tx} of selected){const source=result.sources.find(r=>r.providerAccountId===tx.accountId&&r.providerTransactionId===tx.id);const posting=result.transactions.find(r=>r.id===source?.ledgerId);if(posting)posting.excludeFromReports=selection.excludeFromReports;}
  {const payees=new Map<string,{payee?:string;description:string}>();for(const {tx} of selected){if(!tx.payee||tx.potTransfer)continue;const ledgerId=result.sources.find(s=>s.providerAccountId===tx.accountId&&s.providerTransactionId===tx.id)?.ledgerId;if(ledgerId&&!ledger.transactions.some(old=>old.id===ledgerId))payees.set(ledgerId,{payee:tx.payee,description:tx.description});}result.transactions=applyMonzoPayees(result.transactions,payees).rows;const loads=new Set(selected.filter(({tx})=>tx.isLoad).map(({tx})=>result.sources.find(s=>s.providerAccountId===tx.accountId&&s.providerTransactionId===tx.id)?.ledgerId).filter((id):id is string=>Boolean(id)&&!ledger.transactions.some(old=>old.id===id)));result.transactions=result.transactions.map(t=>loads.has(t.id)?{...t,excludeFromReports:true}:t);}
  result.transactions=applyAutoTagRules(result.transactions,(await loadTags(c,owner)).rules,new Set(result.transactions.filter(t=>!ledger.transactions.some(old=>old.id===t.id)).map(t=>t.id)));
  const categories=new Map<string,{category?:string;amountMinor:string}>();for(const {tx} of selected){const ledgerId=result.sources.find(s=>s.providerAccountId===tx.accountId&&s.providerTransactionId===tx.id)?.ledgerId;if(ledgerId&&!ledger.transactions.some(old=>old.id===ledgerId))categories.set(ledgerId,{category:tx.category,amountMinor:tx.amountMinor});}
  result.transactions=(await applyMonzoCategories(c,owner,result.transactions,categories,new Set((await presentMonzoTransactions(c,owner,result.transactions)).filter(t=>t.bankMovement).map(t=>t.id)))).rows;
  await storeLedger(c,owner,ledger.version,result.transactions,ledger.snapshots);data.sources=z.array(sourceSchema).parse(result.sources);data.preview=null;data.updatedAt=now();const version=await saveMonzoState(c,owner,body.id,'connection',row.version,data);return {connection:connectionView(body.id,version,data),mapped:0,imported:result.transactions.length-ledger.transactions.length};
 });
}
export async function reviewMonzo(owner:string,session:string,input:unknown){
 const body=reviewInput.parse(input);await configured(owner);if(new Set(body.choices).size!==body.choices.length)throw fail();
 const initial=await forOwner(owner,async c=>{const row=await current(c,owner,body.id,body.version);const accounts=await readAccountsWithin(c,owner),ledger=await loadLedger(c,owner);const selections=body.choices.map(choiceId=>{const choice=row.data.choices.find(r=>r.choiceId===choiceId),mapping=row.data.mappings.find(r=>r.choiceId===choiceId);if(!choice||choice.disabled||choice.kind!=='current'||!mapping)throw fail();const account=accounts.find(a=>a.id===mapping.accountId);if(!account||account.kind!=='current')throw fail();return {choiceId,providerId:choice.providerId,accountId:account.id,version:account.version};});return {selections,ledgerVersion:ledger.version};});
 const to=new Date().toISOString(),range:MonzoRange={from:new Date(Date.parse(to)-body.days*86400000).toISOString(),to},provider=new MonzoClient(monzoConfiguration);
 await monzoLifecycle().access(owner,body.id,async(token,signal)=>{
  const rows:(MonzoTransaction&{reviewId:string})[]=[];
  for(const choice of initial.selections){let cursor:string|null=null,complete=false;const seen=new Map<string,MonzoTransaction>();for(let page=0;page<10;page++){
   const result=await provider.transactions(token,choice.providerId,range,cursor,signal);let progress=0;
   for(const tx of result.rows){const existing=seen.get(tx.id);if(existing){if(fingerprint(existing)!==fingerprint(tx))throw fail();continue;}seen.set(tx.id,tx);rows.push({...tx,reviewId:randomUUID()});progress++;if(rows.length>1000)throw new HttpError(409,'Too much history. Select a narrower range.');}
   if(result.complete){complete=true;break;}if(!result.nextCursor||result.nextCursor===cursor||progress===0)throw fail();cursor=result.nextCursor;
  }if(!complete)throw new HttpError(409,'History is incomplete. Select a narrower range.');}
  return rows;
 },body.version,false,(data,rows)=>{
  const createdAt=now(),previewId=randomUUID(),accounts=initial.selections.map(({providerId:_,...r})=>r),digest=fingerprint({purpose:'monzo-preview-v1',owner,id:body.id,session:sessionDigest(session),previewId,range,rows,accounts,ledgerVersion:initial.ledgerVersion});
  return {...data,preview:{id:previewId,digest,sessionDigest:sessionDigest(session),createdAt,range,rows,accounts,ledgerVersion:initial.ledgerVersion}};
 });
 return forOwner(owner,async c=>{const row=await current(c,owner,body.id);const p=row.data.preview;if(!p||p.sessionDigest!==sessionDigest(session))throw fail();const ledger=await loadLedger(c,owner);return {connection:connectionView(body.id,row.version,row.data),previewId:p.id,digest:p.digest,range:p.range,rows:p.rows.map(tx=>({rowId:tx.reviewId,choiceId:row.data.choices.find(r=>r.providerId===tx.accountId)?.choiceId,date:tx.date,description:tx.description,amountMinor:tx.amountMinor,status:tx.status,excludeFromReports:ledger.transactions.find(t=>t.id===row.data.sources.find(s=>s.providerAccountId===tx.accountId&&s.providerTransactionId===tx.id)?.ledgerId)?.excludeFromReports??false})),warnings:['Available balances may already include pending card payments. History import will not change balances.','Review internal pot movements and exclude them from spending reports where appropriate.']};});
}
export async function applyMonzoBalance(owner:string,key:unknown,input:unknown){const body=balanceInput.parse(input);return command(owner,key,{balance:body},async c=>{
 await monzoLock(c,owner);const row=await current(c,owner,body.id,body.version),choice=row.data.choices.find(r=>r.choiceId===body.choiceId),mapping=row.data.mappings.find(r=>r.choiceId===body.choiceId);
 if(!choice||!mapping||choice.disabled||choice.currency!=='GBP'||choice.kind==='unknown'||choice.observedAt!==body.observedAt||Date.parse(choice.observedAt)<Date.now()-900000)throw fail();
 const stored=(await c.query('SELECT kind,payload,version FROM accounts WHERE user_id=$1 AND id=$2 FOR UPDATE',[owner,mapping.accountId])).rows[0];if(!stored||stored.version!==body.accountVersion||stored.kind!==(choice.kind==='current'?'current':'savings'))throw fail();
 const context=(version:number)=>`veloquid:accounts:v1:${owner}:${mapping.accountId}:${stored.kind}:${version}`,details=open<AccountDetails>(stored.payload,context(stored.version));if(details.balanceObservedAt===choice.observedAt)throw fail();
 const ledger=await loadLedger(c,owner),next=stored.version+1;delete details.statementAsOf;details.balanceMinor=choice.availableMinor;details.balanceType='available';details.balanceObservedAt=choice.observedAt;details.ledgerAnchorIds=ledger.transactions.filter(t=>t.account===mapping.accountId&&t.affectsBalance).map(t=>t.id);
 await c.query('UPDATE accounts SET payload=$3,version=$4 WHERE user_id=$1 AND id=$2',[owner,mapping.accountId,JSON.stringify(seal(details,context(next))),next]);await captureBalanceSnapshot(c,owner);
 const data={...row.data,preview:null,updatedAt:now()},version=await saveMonzoState(c,owner,body.id,'connection',row.version,data);return {connection:connectionView(body.id,version,data),accountId:mapping.accountId,accountVersion:next};
 });}
