import {applyAutoTagRules} from "@/lib/domain/auto-tags";
import {loadTags} from "../tags";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { forOwner } from "../db";
import { HttpError, uuid } from "../http";
import { fingerprint, open, seal } from "../encryption";
import { loadLedger, storeLedger } from "../ledger-storage";
import { readAccountsWithin } from "../accounts";
import { captureBalanceSnapshot } from "../balance-snapshots";
import { isDebt, type AccountDetails } from "@/lib/domain/accounts";
import type { ProviderId, Environment } from "@/lib/banking/types";
import type { FinishInput, StartInput, ConnectionSecret } from "./contracts";
import { configuredAdapter, requireBankingRelease } from "./configuration";
import { createAttempt, validateConnection, transitionConnection, connectionView } from "./lifecycle";
import { insertAttempt, loadAttempt, completeAttempt, loadConnection, listConnectionViews, saveConnection } from "./storage";
import { bankLock, loadRuntime, storeRuntime, type ConnectionRuntime } from "./runtime-storage";
import { reconcile, type Mapping } from "./reconcile";
import { ProviderError } from "./transport";
const signal = () => AbortSignal.timeout(45000);
const conflict = () => new HttpError(409,"Bank connection changed or needs review. Reload before continuing.");
const choiceId = (owner:string,id:string,external:string) => fingerprint({purpose:"bank-choice-v1",owner,id,external});
function startInput(attempt: Awaited<ReturnType<typeof loadAttempt>>): StartInput {
  if (!attempt) throw conflict();
  return {ownerId:attempt.data.ownerId,attemptId:attempt.data.id,environment:attempt.data.environment,redirectUrl:attempt.data.redirectUrl,state:""};
}
async function financialLocks(c: Parameters<typeof bankLock>[0],owner:string) {
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",["accounts:"+owner]);
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",["planning:"+owner]);
}
export async function beginConnection(owner:string, provider:ProviderId, environment:Environment) {
  const adapter = configuredAdapter(provider,environment);
  const {attempt,state} = createAttempt(owner,provider,environment);
  await forOwner(owner, async c => {
    await insertAttempt(c,attempt);
    await storeRuntime(c,owner,attempt.id,"attempt",0,{phase:"starting",start:null,connectionId:null});
  });
  // No DB locks span a network request. An abandoned start expires, never auto-retries.
  try {
    const result = await adapter.start({...startInput({version:1,data:attempt}),state},signal());
    await forOwner(owner, async c => {
      await bankLock(c,owner);
      const runtime=await loadRuntime(c,owner,attempt.id,"attempt");
      if (!runtime || runtime.data.phase!=="starting") throw conflict();
      await storeRuntime(c,owner,attempt.id,"attempt",runtime.version,{phase:"ready",start:result,connectionId:null});
    });
    return result.provider === "plaid"
      ? {attemptId:attempt.id,provider:result.provider,hostedLinkUrl:result.hostedLinkUrl}
      : {attemptId:attempt.id,provider:result.provider,authorizationUrl:result.authorizationUrl};
  } catch {
    await forOwner(owner, async c=>{
      await bankLock(c,owner); const runtime=await loadRuntime(c,owner,attempt.id,"attempt");
      if(runtime) await storeRuntime(c,owner,attempt.id,"attempt",runtime.version,{...runtime.data,phase:"uncertain"});
    });
    throw new HttpError(502,"Bank authorisation could not start. Do not retry an uncertain exchange automatically.");
  }
}
export async function finishConnection(owner:string, attemptId:string, state:string, input:FinishInput) {
  requireBankingRelease(); uuid(attemptId);
  if(!/^[A-Za-z0-9_-]{43}$/.test(state)) throw conflict();
  const claimed = await forOwner(owner,async c=>{
    await bankLock(c,owner);
    const a=await loadAttempt(c,owner,attemptId),r=await loadRuntime(c,owner,attemptId,"attempt");
    if(!a || !r || r.data.phase!=="ready" || a.data.status!=="pending" || a.data.provider!==input.provider ||
      Date.parse(a.data.expiresAt)<Date.now()+60000) throw conflict();
    const expected=Buffer.from(a.data.stateDigest,"hex"),actual=Buffer.from(fingerprint({purpose:"bank-state-v1",state}),"hex");
    if(expected.length!==actual.length || !timingSafeEqual(expected,actual)) throw conflict();
    await storeRuntime(c,owner,attemptId,"attempt",r.version,{...r.data,phase:"exchanging"});
    return {attempt:a,handshake:r.data.start};
  });
  const attempt=claimed.attempt;
  let adapter: ReturnType<typeof configuredAdapter> | undefined;
  let secret:ConnectionSecret|undefined;
  try {
    adapter=configuredAdapter(attempt.data.provider,attempt.data.environment);
    secret=await adapter.finish(input,{...startInput(attempt),state,handshake:claimed.handshake||undefined},signal());
    const now=new Date().toISOString(),id=randomUUID();
    // Persist the returned secret BEFORE fetching discovery; failed discovery can retry
    // without re-exchanging a one-use code. The UI never receives this secret.
    await forOwner(owner,async c=>{
      await bankLock(c,owner);
      const runtime=await loadRuntime(c,owner,attemptId,"attempt");
      if(!runtime || runtime.data.phase!=="exchanging") throw conflict();
      await completeAttempt(c,owner,attemptId,state,validateConnection({id,ownerId:owner,provider:attempt.data.provider,
        environment:attempt.data.environment,state:"awaiting_mapping",generation:1,institutionLabel:attempt.data.provider==="plaid"?"Plaid accounts":"Enable Banking accounts",
        secret,consentExpiresAt:null,lastSuccessfulSyncAt:null,createdAt:now,updatedAt:now}));
      await storeRuntime(c,owner,id,"connection",0,{accounts:[],mappings:[],sources:[],cursor:null,job:null});
      await storeRuntime(c,owner,attemptId,"attempt",runtime.version,{phase:"finished",start:null,connectionId:id});
    });
    return {connectionId:id};
  } catch {
    // COMMIT can succeed even when its acknowledgement is lost. Resolve durable
    // completion under the same owner lock BEFORE compensating remotely.
    let completed: string | null;
    try {
      completed = await forOwner(owner, async c => {
        await bankLock(c,owner);
        const runtime = await loadRuntime(c,owner,attemptId,"attempt");
        if (!runtime) throw conflict();
        if (runtime.data.phase === "finished") {
          if (!runtime.data.connectionId) throw conflict();
          const saved = await loadConnection(c,owner,runtime.data.connectionId);
          if (!saved || saved.data.provider !== attempt.data.provider || saved.data.environment !== attempt.data.environment)
            throw conflict();
          return saved.data.id;
        }
        // This transaction established that no completion is persisted. Fence the
        // attempt before attempting cleanup; future callbacks cannot re-exchange it.
        await storeRuntime(c,owner,attemptId,"attempt",runtime.version,{...runtime.data,phase:"uncertain"});
        return null;
      });
    } catch {
      // Unknown database outcome is NOT evidence that the connection was unsaved.
      // Leave provider access alone and require recovery/provider-side review.
      throw new HttpError(409,"Unable to confirm whether authorisation was saved. Review bank connections before starting again; provider access was not automatically revoked.");
    }
    if (completed) return {connectionId:completed};
    if(secret && adapter) {
      try { await adapter.revoke({ownerId:owner,secret,environment:attempt.data.environment,signal:signal()}); }
      catch { /* No token logging; uncertain state remains visible for review. */ }
    }
    throw new HttpError(409,"Bank authorisation outcome needs review. Do not reuse its code; check provider-side access before starting again.");
  }
}
export async function connectionDetails(owner:string,id:string) {
  requireBankingRelease(); uuid(id);
  return forOwner(owner,async c=>{
    const conn=await loadConnection(c,owner,id),runtime=await loadRuntime(c,owner,id,"connection");
    if(!conn||!runtime) throw conflict();
    return {connection:connectionView(conn.data),version:conn.version,runtimeVersion:runtime.version,
      accounts:runtime.data.accounts.map(a=>({choiceId:choiceId(owner,id,a.providerAccountId),name:a.name,currency:a.currency,kind:a.kind,
        maskedIdentification:a.maskedIdentification,balance:a.balance,
        accountId:runtime.data.mappings.find(m=>m.providerAccountId===a.providerAccountId)?.accountId||null})),
      job:runtime.data.job?{state:runtime.data.job.state,kind:runtime.data.job.kind,error:runtime.data.job.error}:null};
  });
}
export async function connections(owner:string) {
  requireBankingRelease();return forOwner(owner,c=>listConnectionViews(c,owner));
}
export async function discover(owner:string,id:string) {
  requireBankingRelease();uuid(id);
  const conn=await forOwner(owner,c=>loadConnection(c,owner,id));
  if(!conn||!conn.data.secret||!["awaiting_mapping","connected"].includes(conn.data.state)) throw conflict();
  const adapter=configuredAdapter(conn.data.provider,conn.data.environment);
  const args={ownerId:owner,secret:conn.data.secret,environment:conn.data.environment,signal:signal()};
  const accounts=await adapter.accounts(args);
  const consent=adapter.consent ? await adapter.consent(args) : null;
  if(accounts.length>100 || new Set(accounts.map(a=>a.providerAccountId)).size!==accounts.length) throw conflict();
  await forOwner(owner,async c=>{
    await bankLock(c,owner);const current=await loadConnection(c,owner,id),r=await loadRuntime(c,owner,id,"connection");
    if(!current||!r||current.data.generation!==conn.data.generation) throw conflict();
    // Never silently discard an already mapped account when provider scope changes.
    if(r.data.mappings.some(m=>!accounts.some(a=>a.providerAccountId===m.providerAccountId))) throw conflict();
    await storeRuntime(c,owner,id,"connection",r.version,{...r.data,accounts});
    if(consent) await updateSyncMetadata(c,owner,current.version,{...current.data,
      consentExpiresAt:consent.expiresAt,institutionLabel:consent.institutionLabel,updatedAt:new Date().toISOString()});
  });
  return connectionDetails(owner,id);
}
export async function mapAccounts(owner:string,id:string,runtimeVersion:number,choices:{choiceId:string;accountId:string;accountVersion:number}[]) {
  requireBankingRelease();uuid(id);
  if(!Array.isArray(choices)||!choices.length||choices.length>100) throw conflict();
  await forOwner(owner,async c=>{
    await financialLocks(c,owner);await bankLock(c,owner);
    const conn=await loadConnection(c,owner,id),r=await loadRuntime(c,owner,id,"connection"),local=await readAccountsWithin(c,owner);
    if(!conn||!r||r.version!==runtimeVersion||conn.data.state!=="awaiting_mapping"||r.data.sources.length) throw conflict();
    const mappings:Mapping[]=choices.map(choice=>{
      const a=r.data.accounts.find(a=>choiceId(owner,id,a.providerAccountId)===choice.choiceId), b=local.find(b=>b.id===choice.accountId);
      if(!a||!b||b.version!==choice.accountVersion||a.currency!=="GBP"||b.currency!=="GBP"||
         (a.kind!=="unknown"&&a.kind!==b.kind)) throw conflict();
      return {providerAccountId:a.providerAccountId,accountId:b.id};
    });
    if(new Set(mappings.map(m=>m.accountId)).size!==mappings.length || new Set(mappings.map(m=>m.providerAccountId)).size!==mappings.length) throw conflict();
    for(const other of await listConnectionViews(c,owner)) {
      if(other.id===id||other.state==="disconnected") continue;
      const runtime=await loadRuntime(c,owner,other.id,"connection");
      if(runtime?.data.mappings.some(m=>mappings.some(n=>n.accountId===m.accountId))) throw new HttpError(409,"An account already has an active bank feed. Disconnect it before linking another.");
    }
    for(const mapping of mappings)await (await import("../monzo/imports")).assertMonzoAccountUnlinked(c,owner,mapping.accountId);
    await storeRuntime(c,owner,id,"connection",r.version,{...r.data,mappings});
    await saveConnection(c,owner,id,conn.version,conn.data.generation,transitionConnection(conn.data,"connected"));
  });
  return connectionDetails(owner,id);
}
export async function queueWork(owner:string,id:string,kind:"sync"|"revoke") {
  requireBankingRelease();uuid(id);
  await forOwner(owner,async c=>{
    await bankLock(c,owner);let conn=await loadConnection(c,owner,id);const r=await loadRuntime(c,owner,id,"connection");
    if(!conn||!r||!conn.data.secret) throw conflict();
    if(kind==="revoke"&&conn.data.state!=="disconnect_pending") {
      conn=await saveConnection(c,owner,id,conn.version,conn.data.generation,transitionConnection(conn.data,"disconnect_pending"));
    }
    if(kind==="sync"&&conn.data.state!=="connected") throw conflict();
    if(r.data.job?.kind===kind&&r.data.job.state!=="review") return;
    await storeRuntime(c,owner,id,"connection",r.version,{...r.data,job:{kind,state:"queued",generation:conn.data.generation,
      runAfter:new Date().toISOString(),leaseToken:null,leaseUntil:null,attempts:0,error:null}});
  });
}
export async function runWork(owner:string,id:string) {
  requireBankingRelease();uuid(id);
  const work=await forOwner(owner,async c=>{
    await bankLock(c,owner);const conn=await loadConnection(c,owner,id),r=await loadRuntime(c,owner,id,"connection"),now=Date.now();
    if(!conn||!r||!r.data.job||!conn.data.secret) return null;
    const j=r.data.job;
    if(j.kind==="sync"&&conn.data.state==="connected"&&conn.data.consentExpiresAt&&Date.parse(conn.data.consentExpiresAt)<=now) {
      await saveConnection(c,owner,id,conn.version,conn.data.generation,transitionConnection(conn.data,"reconnect_required"));
      await storeRuntime(c,owner,id,"connection",r.version,{...r.data,job:null});return null;
    }
    if(j.state==="review"||Date.parse(j.runAfter)>now||(j.state==="running"&&Date.parse(j.leaseUntil||"")>now)) return null;
    if(conn.data.generation!==j.generation) throw conflict();
    if(j.kind==="revoke"&&j.state==="running") {
      // Unknown remote revocation is not blindly retried; retain secret and show review.
      await storeRuntime(c,owner,id,"connection",r.version,{...r.data,job:{...j,state:"review",error:"REVOCATION_OUTCOME_UNCERTAIN"}});return null;
    }
    const leaseToken=randomUUID(),job={...j,state:"running" as const,attempts:j.attempts+1,leaseToken,leaseUntil:new Date(now+120000).toISOString()};
    await storeRuntime(c,owner,id,"connection",r.version,{...r.data,job});
    return {connection:conn.data,runtime:{...r.data,job}};
  });
  if(!work) return {worked:false};
  const conn=work.connection,r=work.runtime,j=r.job!;
  try {
    const adapter=configuredAdapter(conn.provider,conn.environment);
    const args={ownerId:owner,secret:conn.secret!,environment:conn.environment,signal:signal()};
    const batch=j.kind==="sync"?await adapter.sync({...args,cursor:r.cursor,from:new Date(Date.now()-90*86400000).toISOString().slice(0,10),to:new Date().toISOString().slice(0,10),maxRecords:1000}):null;
    if(j.kind==="revoke") await adapter.revoke(args);
    await forOwner(owner,async c=>{
      await financialLocks(c,owner);await bankLock(c,owner);
      const current=await loadConnection(c,owner,id),runtime=await loadRuntime(c,owner,id,"connection");
      if(!current||!runtime||current.data.generation!==j.generation||runtime.data.job?.leaseToken!==j.leaseToken) throw conflict();
      if(j.kind==="revoke") {
        await saveConnection(c,owner,id,current.version,current.data.generation,transitionConnection(current.data,"disconnected"));
        await storeRuntime(c,owner,id,"connection",runtime.version,{...runtime.data,job:null});return;
      }
      if(!batch||!batch.complete||current.data.state!=="connected") throw conflict();
      const ledger=await loadLedger(c,owner),accounts=await readAccountsWithin(c,owner);
      const result=reconcile({transactions:ledger.transactions,sources:runtime.data.sources,mappings:runtime.data.mappings,batch,accountIds:accounts.map(a=>a.id)});
      result.transactions=applyAutoTagRules(result.transactions,(await loadTags(c,owner)).rules,new Set(result.transactions.filter(t=>!ledger.transactions.some(old=>old.id===t.id)).map(t=>t.id)));
      await storeLedger(c,owner,ledger.version,result.transactions);
      await storeRuntime(c,owner,id,"connection",runtime.version,{...runtime.data,sources:result.sources,cursor:batch.nextCursor,job:null});
      // Financial records and provider cursor are committed together, without balance posting.
      const next={...current.data,lastSuccessfulSyncAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
      await updateSyncMetadata(c,owner,current.version,next);
    });
    return {worked:true};
  } catch(error) {
    await forOwner(owner,async c=>{
      await bankLock(c,owner);const runtime=await loadRuntime(c,owner,id,"connection");
      if(runtime?.data.job?.leaseToken!==j.leaseToken) return;
      const transient=error instanceof ProviderError&&["RATE_LIMITED","NETWORK_ERROR","REQUEST_INTERRUPTED"].includes(error.code)&&j.kind==="sync"&&j.attempts<4;
      await storeRuntime(c,owner,id,"connection",runtime.version,{...runtime.data,job:{...j,state:transient?"queued":"review",leaseToken:null,leaseUntil:null,
        runAfter:new Date(Date.now()+Math.min(3600000,30000*2**j.attempts)).toISOString(),error:transient?"RETRY_PENDING":"BANK_DATA_REVIEW_REQUIRED"}});
    });
    return {worked:false,review:true};
  }
}
async function updateSyncMetadata(c:Parameters<typeof bankLock>[0],owner:string,version:number,input:Parameters<typeof validateConnection>[0]) {
  const next=validateConnection(input),v=version+1;
  const result=await c.query("UPDATE bank_connections SET payload=$4,version=$5 WHERE user_id=$1 AND id=$2 AND version=$3",[owner,next.id,version,
    JSON.stringify(seal(next,`veloquid:bank-connection:v1:${owner}:${next.id}:${v}`)),v]);
  if(result.rowCount!==1) throw conflict();
}
export async function applyObservedBalance(owner:string,id:string,choice:string,accountVersion:number,runtimeVersion:number) {
  requireBankingRelease();uuid(id);
  await forOwner(owner,async c=>{
    await financialLocks(c,owner);await bankLock(c,owner);
    const conn=await loadConnection(c,owner,id),r=await loadRuntime(c,owner,id,"connection");
    if(!conn||!r||r.version!==runtimeVersion||conn.data.state!=="connected") throw conflict();
    const external=r.data.accounts.find(a=>choiceId(owner,id,a.providerAccountId)===choice),mapping=r.data.mappings.find(m=>m.providerAccountId===external?.providerAccountId);
    if(!external||!mapping||external.currency!=="GBP"||external.balance?.type!=="current"||external.kind==="unknown") throw conflict();
    if(Date.now()-Date.parse(external.balance.observedAt)>15*60000) throw new HttpError(409,"Refresh and review the bank balance before applying it.");
    const applied=r.data.appliedBalances||[];
    if(applied.some(a=>a.accountId===mapping.accountId&&a.observedAt===external.balance!.observedAt))
      throw new HttpError(409,"This retrieved balance was already applied. Refresh and review a new observation.");
    const row=(await c.query("SELECT kind,payload,version FROM accounts WHERE user_id=$1 AND id=$2 FOR UPDATE",[owner,mapping.accountId])).rows[0];
    if(!row||row.version!==accountVersion) throw conflict();
    const d=open<AccountDetails>(row.payload,`veloquid:accounts:v1:${owner}:${mapping.accountId}:${row.kind}:${row.version}`),ledger=await loadLedger(c,owner);
    const signed=BigInt(external.balance.signedMinor),v=row.version+1;
    d.balanceMinor=(isDebt(row.kind)?-signed:signed).toString();
    d.ledgerAnchorIds=ledger.transactions.filter(t=>t.account===mapping.accountId&&t.affectsBalance).map(t=>t.id);delete d.statementAsOf;
    await c.query("UPDATE accounts SET payload=$3,version=$4 WHERE user_id=$1 AND id=$2",[owner,mapping.accountId,
      JSON.stringify(seal(d,`veloquid:accounts:v1:${owner}:${mapping.accountId}:${row.kind}:${v}`)),v]);
    await storeRuntime(c,owner,id,"connection",r.version,{...r.data,appliedBalances:[
      ...applied.filter(a=>a.accountId!==mapping.accountId),{choiceId:choice,accountId:mapping.accountId,observedAt:external.balance.observedAt}
    ]});
    await captureBalanceSnapshot(c,owner);
  });
}
export async function findAttemptForState(owner:string,state:string) {
  requireBankingRelease();
  if(!/^[A-Za-z0-9_-]{43}$/.test(state)) throw conflict();
  return forOwner(owner,async c=>{
    const ids=(await c.query("SELECT id FROM bank_authorisation_attempts WHERE user_id=$1 ORDER BY id LIMIT 101",[owner])).rows;
    if(ids.length>100) throw conflict();
    const digest=Buffer.from(fingerprint({purpose:"bank-state-v1",state}),"hex"),matches:string[]=[];
    for(const row of ids) {
      const a=await loadAttempt(c,owner,row.id);
      if(a?.data.status==="pending"&&Date.parse(a.data.expiresAt)>Date.now()) {
        const expected=Buffer.from(a.data.stateDigest,"hex");
        if(expected.length===digest.length&&timingSafeEqual(expected,digest)) matches.push(row.id);
      }
    }
    if(matches.length!==1) throw conflict();return matches[0];
  });
}
export async function assertAccountUnlinked(c:Parameters<typeof bankLock>[0],owner:string,accountId:string) {
  // Current schema is intentionally unapplied; disabled code must not query it.
  const { BANKING_RELEASE_READY }=await import("./configuration");
  if(!BANKING_RELEASE_READY) return;
  await bankLock(c,owner);
  for(const connection of await listConnectionViews(c,owner)) {
    if(connection.state==="disconnected") continue;
    const r=await loadRuntime(c,owner,connection.id,"connection");
    if(r?.data.mappings.some(m=>m.accountId===accountId)) throw new HttpError(409,"Disconnect this account's bank feed before deleting it. Imported history will be retained.");
  }
}

export async function authorisationAttempts(owner:string) {
  requireBankingRelease();
  return forOwner(owner,async c=>{
    const ids=(await c.query("SELECT id FROM bank_authorisation_attempts WHERE user_id=$1 ORDER BY id LIMIT 101",[owner])).rows;
    if(ids.length>100) throw conflict();
    const views=[];
    for(const row of ids) {
      const attempt=await loadAttempt(c,owner,row.id),runtime=await loadRuntime(c,owner,row.id,"attempt");
      if(!attempt) throw conflict();
      // Explicit safe projection: no raw state, Link tokens, codes, redirect URLs or secrets.
      views.push({id:attempt.data.id,provider:attempt.data.provider,environment:attempt.data.environment,
        createdAt:attempt.data.createdAt,expiresAt:attempt.data.expiresAt,
        phase:runtime?.data.phase||"uncertain",connectionId:runtime?.data.phase==="finished"?runtime.data.connectionId:null,
        expired:Date.parse(attempt.data.expiresAt)<=Date.now()});
    }
    return views.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  });
}
