import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {enduteCategoryTarget} from '@/lib/domain/endute-categories';
import type {Transaction} from '../ledger-storage';
import {loadTags} from '../tags';
import {seal} from '../encryption';
import {attachPreferenceTags} from '../preference-storage';
export interface CategoryInput {category:string|null;amountMinor:string;accountType?:string}
/** Applies trusted Endute categories to eligible NEW rows only: still Uncategorised, never manual, not rule-tagged,
 * not transfers or excluded rows. Merchant auto-tag rules run first and always win. Caller holds the planning lock. */
export async function applyEnduteCategories(c:PoolClient,owner:string,rows:Transaction[],categories:Map<string,CategoryInput>,overrides:Record<string,string>){
 const tags=await loadTags(c,owner),list=[...tags.tags];let created=0,tagged=0;
 const out=rows.map(row=>{
  const info=categories.get(row.id);if(!info||row.tagId!=='uncategorised'||row.manualTag||row.tagRuleId||row.transferId||row.bankMovement||row.excludeFromReports)return row;
  const target=enduteCategoryTarget(info.category,info.amountMinor,overrides,info.accountType);if(!target)return row;
  let tagId:string;
  if('tagId' in target)tagId=target.tagId;
  else{const match=list.find(t=>t.name.toLocaleLowerCase('en-GB')===target.name.toLocaleLowerCase('en-GB'));if(match)tagId=match.id;else{if(list.length>=25)return row;tagId=randomUUID();list.push({id:tagId,name:target.name,color:target.color,icon:target.icon,parent:''});created++;}}
  tagged++;return {...row,tagId};
 });
 if(created){
  const next=tags.version+1,added=new Set(list.filter(t=>!tags.tags.some(o=>o.id===t.id)).map(t=>t.id));
  await c.query('INSERT INTO tag_sets(user_id,payload,version) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,version=excluded.version',[owner,JSON.stringify(seal({tags:list,detailed:tags.detailed,rules:tags.rules},`veloquid:tags:v1:${owner}:${next}`)),next]);
  await attachPreferenceTags(c,owner,added);
 }
 return {rows:out,tagged,created};
}
/** payee: enrichment.merchant_name -> counterparty -> description, cleaned and capped at 80 characters. */
export function payeeOf(tx:{description:string;counterparty?:string|null;enrichment?:{merchant_name?:string|null}|null}):string{
 const clean=(v?:string|null)=>(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,80);
 return clean(tx.enrichment?.merchant_name)||clean(tx.counterparty)||clean(tx.description)||'Bank transaction';
}
