import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {monzoCategoryTarget} from '@/lib/domain/monzo-categories';
import type {Transaction} from '../ledger-storage';
import {loadTags} from '../tags';
import {seal} from '../encryption';
import {attachPreferenceTags} from '../preference-storage';
// Applies Monzo categories to eligible rows only: still Uncategorised, never
// manually tagged, not rule-tagged, not transfers, pot movements or rows
// excluded from reports. Merchant rules run first, so they always win.
// Caller must hold the planning lock.
export async function applyMonzoCategories(c:PoolClient,owner:string,rows:Transaction[],categories:Map<string,{category?:string;amountMinor:string}>,potIds:Set<string>=new Set()){
 const tags=await loadTags(c,owner),list=[...tags.tags];let created=0,tagged=0;
 const out=rows.map(row=>{
  const info=categories.get(row.id);if(!info||row.tagId!=='uncategorised'||row.manualTag||row.tagRuleId||row.transferId||row.bankMovement||row.excludeFromReports||potIds.has(row.id))return row;
  const target=monzoCategoryTarget(info.category,info.amountMinor);if(!target)return row;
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

// Replaces a bank-reference description with Monzo's payee name, only while the
// entry still shows the original description (never over a user or rule name).
export function applyMonzoPayees(rows:Transaction[],payees:Map<string,{payee?:string;description:string}>){
 let renamed=0;const out=rows.map(row=>{const info=payees.get(row.id);if(!info?.payee||row.transferId||row.bankMovement||row.name!==info.description.slice(0,80)||row.name===info.payee)return row;renamed++;return {...row,name:info.payee};});
 return {rows:out,renamed};
}
