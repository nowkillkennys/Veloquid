import {presentMonzoTransactions} from './monzo/presentation';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {forOwner} from './db';
import {attachPreferenceTags} from './preference-storage';
import {loadTags,builtinTagIds,type TagSet} from './tags';
import {loadLedger,storeLedger} from './ledger-storage';
import {seal,fingerprint} from './encryption';
import {uuid,HttpError} from './http';
import {starterRules} from '@/lib/domain/starter-rules';
import {applyAutoTagRules,merchantMatches,normaliseMerchant,autoTagRuleSchema} from '@/lib/domain/auto-tags';
const inputSchema=z.object({action:z.enum(['save','remove','starter']),version:z.number().int().nonnegative(),ledgerVersion:z.number().int().nonnegative(),id:z.string().uuid().nullable(),merchant:z.string().trim().min(2).max(80).optional(),tagId:z.string().min(1).max(64).optional(),tagName:z.string().trim().min(1).max(40).optional(),enabled:z.boolean().optional(),displayName:z.string().trim().max(80).optional(),excludeFromReports:z.boolean().optional(),applyExisting:z.boolean().default(false)}).strict();
export async function readAutoTags(owner:string,merchant='National Lottery'){
 if(merchant.length>80)throw new HttpError(400,'Merchant description is too long');
 return forOwner(owner,async c=>{const tags=await loadTags(c,owner),ledger=await loadLedger(c,owner),presented=await presentMonzoTransactions(c,owner,ledger.transactions);return {version:tags.version,ledgerVersion:ledger.version,merchant,detailed:tags.detailed,rules:tags.rules,tags:tags.tags,starter:starterRules.filter(r=>!tags.rules.some(x=>normaliseMerchant(x.merchant)===normaliseMerchant(r.merchant))).map(r=>({merchant:r.merchant,tag:r.tagName??r.tagId})),matched:applyAutoTagRules(presented,[{id:'11111111-1111-4111-8111-111111111111',merchant,tagId:'preview',enabled:true}]).filter((t,i)=>t.tagId!==ledger.transactions[i].tagId).length};});
}
export async function autoTagCommand(owner:string,keyValue:unknown,input:unknown){
 const body=inputSchema.parse(input),key=uuid(keyValue),signature=fingerprint({purpose:'auto-tag-command-v1',owner,body});
 return forOwner(owner,async c=>{
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['planning:'+owner]);
  const prior=(await c.query('SELECT fingerprint,result FROM command_receipts WHERE user_id=$1 AND key=$2',[owner,key])).rows[0];if(prior){if(prior.fingerprint!==signature)throw new HttpError(409,'This rule save belongs to another draft');return prior.result;}
  const current=await loadTags(c,owner),ledger=await loadLedger(c,owner);if(current.version!==body.version||(body.applyExisting&&ledger.version!==body.ledgerVersion))throw new HttpError(409,'Tags or transactions changed. Review the rule again.');
  const data:TagSet={tags:[...current.tags],detailed:current.detailed,rules:[...current.rules]};let ruleId=body.id,tagId=body.tagId;
  let added:string[]=[];
  if(body.action==='starter'){
   for(const starter of starterRules){
    if(data.rules!.some(r=>normaliseMerchant(r.merchant)===normaliseMerchant(starter.merchant)))continue;
    let target=starter.tagId;
    if(!target){const match=data.tags.find(t=>t.name.toLocaleLowerCase('en-GB')===starter.tagName!.toLocaleLowerCase('en-GB'));if(match)target=match.id;else{if(data.tags.length>=25)continue;target=randomUUID();data.tags.push({id:target,name:starter.tagName!,color:'#ab47bc',icon:'gifts.svg',parent:''});}}
    const id=randomUUID();added.push(id);data.rules!.push(autoTagRuleSchema.parse({id,merchant:starter.merchant,tagId:target,enabled:true}));
   }
   if(data.rules!.length>150)throw new HttpError(400,'Use up to 150 auto-tagging rules');
  }
  else if(body.action==='remove'){if(!ruleId||!data.rules!.some(r=>r.id===ruleId))throw new HttpError(404,'Tag rule no longer exists');data.rules=data.rules!.filter(r=>r.id!==ruleId);}
  else{
   if(!body.merchant||!normaliseMerchant(body.merchant))throw new HttpError(400,'Enter a merchant description');
   if(Boolean(body.tagId)===Boolean(body.tagName))throw new HttpError(400,'Choose a tag or create one');
   if(body.tagName){const match=data.tags.find(t=>t.name.toLocaleLowerCase('en-GB')===body.tagName!.toLocaleLowerCase('en-GB'));if(match)tagId=match.id;else{if(data.tags.length>=25)throw new HttpError(400,'Custom tag capacity reached');if(['income','home','groceries','transport','bills','eating out','shopping','uncategorised'].includes(body.tagName.toLowerCase()))throw new HttpError(400,'Choose the existing built-in tag');tagId=randomUUID();data.tags.push({id:tagId,name:body.tagName,color:'#7e57c2',icon:'money.svg',parent:''});}}
   if(!tagId||!builtinTagIds.includes(tagId)&&!data.tags.some(t=>t.id===tagId))throw new HttpError(400,'Choose an available tag');
   if(ruleId&&!data.rules!.some(r=>r.id===ruleId))throw new HttpError(404,'Tag rule no longer exists');ruleId??=randomUUID();
   if(data.rules!.some(r=>r.id!==ruleId&&normaliseMerchant(r.merchant)===normaliseMerchant(body.merchant!)))throw new HttpError(409,'A rule already exists for this merchant');
   data.rules=data.rules!.filter(r=>r.id!==ruleId).concat(autoTagRuleSchema.parse({id:ruleId,merchant:body.merchant,tagId,enabled:body.enabled??true,...(body.displayName?{displayName:body.displayName}:{}),...(body.excludeFromReports?{excludeFromReports:true}:{})}));if(data.rules.length>150)throw new HttpError(400,'Use up to 150 auto-tagging rules');added=[ruleId];
  }
  const applying=body.applyExisting&&body.action!=='remove';const presented=applying?await presentMonzoTransactions(c,owner,ledger.transactions):ledger.transactions,classified=applying?applyAutoTagRules(presented,data.rules!.filter(r=>added.includes(r.id))):ledger.transactions;
  const renamed=(i:number)=>classified[i].name!==presented[i].name,excluded=(i:number)=>Boolean(classified[i].excludeFromReports)&&!presented[i].excludeFromReports;
  const transactions=ledger.transactions.map((row,i)=>classified[i].tagId===row.tagId&&!renamed(i)&&!excluded(i)?row:{...row,...(excluded(i)?{excludeFromReports:true}:{}),...(classified[i].tagId!==row.tagId?{tagId:classified[i].tagId,tagRuleId:classified[i].tagRuleId}:{}),...(renamed(i)?{name:classified[i].name}:{})});
  const changed=transactions.filter((row,i)=>row!==ledger.transactions[i]).length,next=current.version+1;
  await c.query('INSERT INTO tag_sets(user_id,payload,version) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,version=excluded.version',[owner,JSON.stringify(seal(data,`veloquid:tags:v1:${owner}:${next}`)),next]);
  await attachPreferenceTags(c,owner,new Set(data.tags.filter(t=>!current.tags.some(o=>o.id===t.id)).map(t=>t.id)));
  const ledgerVersion=changed?await storeLedger(c,owner,ledger.version,transactions,ledger.snapshots):ledger.version;
  const result={ruleId,tagId,version:next,ledgerVersion,taggedCount:changed,addedRules:added.length};await c.query('INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)',[owner,key,signature,JSON.stringify(result)]);return result;
 });
}
