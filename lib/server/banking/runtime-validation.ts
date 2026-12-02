import { HttpError } from "../http";
import { recordId } from "./lifecycle";
import type { AttemptRuntime, ConnectionRuntime } from "./runtime-storage";
const fail=():never=>{throw new HttpError(409,"Invalid bank runtime record. Review the connection before continuing.");};
function object(value:unknown,required:string[],optional:string[]=[]):Record<string,unknown>{
 if(!value||typeof value!=="object"||Array.isArray(value))return fail();
 const row=value as Record<string,unknown>;
 if(required.some(k=>!Object.hasOwn(row,k))||Object.keys(row).some(k=>!required.includes(k)&&!optional.includes(k)))return fail();
 return row;
}
function text(value:unknown,max:number){if(typeof value!=="string"||!value.length||value.length>max||/[\u0000-\u001f\u007f]/.test(value))return fail();return value;}
function array(value:unknown,max:number){if(!Array.isArray(value)||value.length>max)return fail();return value;}
function choice(value:unknown,values:string[]){if(typeof value!=="string"||!values.includes(value))return fail();return value;}
function time(value:unknown){const s=text(value,24),d=new Date(s);if(!Number.isFinite(d.getTime())||d.toISOString()!==s)return fail();return s;}
function day(value:unknown){const s=text(value,10),d=new Date(s+'T12:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||s<'1900-01-01'||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)return fail();}
function minor(value:unknown){const s=text(value,12);if(!/^-?(0|[1-9]\d*)$/.test(s)||BigInt(s).toString()!==s||BigInt(s)>100000000n||BigInt(s)<-100000000n)return fail();}
function bool(value:unknown){if(typeof value!=="boolean")fail();}
function url(value:unknown,plaid=false){let u:URL;try{u=new URL(text(value,8192));}catch{return fail();}if(u.protocol!=="https:"||u.username||u.password||u.port||(plaid&&(u.hostname!=="secure.plaid.com"||!u.pathname.startsWith('/hl/'))))fail();}
function transaction(value:unknown){
 const r=object(value,['providerAccountId','providerTransactionId','currency','signedMinor','status','date','description'],['pendingTransactionId']);
 text(r.providerAccountId,512);if(r.providerTransactionId!==null)text(r.providerTransactionId,512);
 if(r.pendingTransactionId!==null&&r.pendingTransactionId!==undefined)text(r.pendingTransactionId,512);
 if(!/^[A-Z]{3}$/.test(text(r.currency,3)))fail();minor(r.signedMinor);choice(r.status,['booked','pending']);day(r.date);text(r.description,2048);
}
function archived(value:unknown){
 const r=object(value,['id','name','date','amountMinor','account','tagId','notes','affectsBalance'],['excludeFromReports','transferId','manualTag','tagRuleId']);
 recordId(r.id);text(r.name,80);day(r.date);minor(r.amountMinor);if(r.account!==null)recordId(r.account);text(r.tagId,64);
 if(typeof r.notes!=='string'||r.notes.length>200||r.affectsBalance!==false||r.transferId!==undefined)fail();
 if(r.excludeFromReports!==undefined)bool(r.excludeFromReports);if(r.manualTag!==undefined)bool(r.manualTag);if(r.tagRuleId!==undefined)recordId(r.tagRuleId);
}
export function validateRuntime(kind:'attempt'|'connection',value:unknown):AttemptRuntime|ConnectionRuntime{
 try {if(Buffer.byteLength(JSON.stringify(value))>2*1024*1024)fail();}catch{return fail();}
 if(kind==='attempt'){
  const r=object(value,['phase','start','connectionId']);choice(r.phase,['starting','ready','exchanging','uncertain','finished']);
  if(r.connectionId!==null)recordId(r.connectionId);
  if(r.start!==null){
   const p=object(r.start,['provider'],['linkToken','hostedLinkUrl','authorizationUrl']);
   if(p.provider==='plaid'){
    text(p.linkToken,2048);if(p.hostedLinkUrl!==undefined)url(p.hostedLinkUrl,true);if(p.authorizationUrl!==undefined)fail();
   }else if(p.provider==='enable-banking'){
    url(p.authorizationUrl);if(p.linkToken!==undefined||p.hostedLinkUrl!==undefined)fail();
   }else fail();
  }
  if((r.phase==='ready'||r.phase==='exchanging')&&r.start===null)fail();
  if(r.phase==='starting'&&(r.start!==null||r.connectionId!==null))fail();
  if(r.phase==='finished'?(r.start!==null||r.connectionId===null):r.connectionId!==null)fail();
  return value as AttemptRuntime;
 }
 const r=object(value,['accounts','mappings','sources','cursor','job'],['appliedBalances']);
 const accounts=array(r.accounts,100),mappings=array(r.mappings,100),sources=array(r.sources,1000);
 const seenAccounts=new Set<string>(),seenMappings=new Set<string>(),seenLocal=new Set<string>(),seenSources=new Set<string>();
 for(const value of accounts){
  const a=object(value,['providerAccountId','currency','kind','name'],['maskedIdentification','balance']);
  const id=text(a.providerAccountId,512);if(seenAccounts.has(id))fail();seenAccounts.add(id);
  if(!/^[A-Z]{3}$/.test(text(a.currency,3)))fail();choice(a.kind,['current','savings','credit_card','unknown']);text(a.name,512);
  if(a.maskedIdentification!==undefined)text(a.maskedIdentification,32);
  if(a.balance!==undefined){const b=object(a.balance,['signedMinor','type','observedAt']);minor(b.signedMinor);choice(b.type,['current','available']);time(b.observedAt);}
 }
 for(const value of mappings){const m=object(value,['providerAccountId','accountId']),id=text(m.providerAccountId,512),local=recordId(m.accountId);
  if(seenMappings.has(id)||seenLocal.has(local)||!seenAccounts.has(id))fail();seenMappings.add(id);seenLocal.add(local);
 }
 for(const value of sources){
  const s=object(value,['providerAccountId','providerTransactionId','ledgerId','status','last'],['archived']);
  const id=text(s.providerAccountId,512),external=text(s.providerTransactionId,512),key=JSON.stringify([id,external]);
  if(seenSources.has(key))fail();seenSources.add(key);if(s.ledgerId!==null)recordId(s.ledgerId);choice(s.status,['booked','pending','removed']);transaction(s.last);
  const last=s.last as Record<string,unknown>;if(last.providerAccountId!==id||last.providerTransactionId!==external)fail();
  if(s.archived!==undefined)archived(s.archived);
 }
 if(r.cursor!==null)text(r.cursor,4096);
 if(r.appliedBalances!==undefined){const seen=new Set<string>();for(const value of array(r.appliedBalances,100)){
  const a=object(value,['choiceId','observedAt','accountId']);if(!/^[a-f0-9]{64}$/.test(text(a.choiceId,64)))fail();time(a.observedAt);const id=recordId(a.accountId);if(seen.has(id)||!seenLocal.has(id))fail();seen.add(id);
 }}
 if(r.job!==null){
  const j=object(r.job,['state','kind','generation','runAfter','leaseToken','leaseUntil','attempts','error']);
  choice(j.state,['queued','running','review']);choice(j.kind,['sync','revoke']);time(j.runAfter);
  if(typeof j.generation!=='number'||!Number.isSafeInteger(j.generation)||j.generation<1||typeof j.attempts!=='number'||!Number.isInteger(j.attempts)||j.attempts<0||j.attempts>100)fail();
  if(j.leaseToken!==null)recordId(j.leaseToken);if(j.leaseUntil!==null)time(j.leaseUntil);
  if(j.state==='running'&&(j.leaseToken===null||j.leaseUntil===null))fail();
  if(j.state==='queued'&&(j.leaseToken!==null||j.leaseUntil!==null))fail();
  if(j.error!==null&&!/^[A-Z_]{1,80}$/.test(text(j.error,80)))fail();
 }
 return value as ConnectionRuntime;
}
