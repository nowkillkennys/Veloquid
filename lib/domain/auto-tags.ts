import {z} from 'zod';
import type {Transaction} from '../server/ledger-storage';
export const autoTagRuleSchema=z.object({id:z.string().uuid(),merchant:z.string().trim().min(2).max(80),tagId:z.string().min(1).max(64),enabled:z.boolean()}).strict();
export type AutoTagRule=z.infer<typeof autoTagRuleSchema>;
export const normaliseMerchant=(value:string)=>value.normalize('NFKC').toLocaleLowerCase('en-GB').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
export function merchantMatches(name:string,merchant:string){const needle=normaliseMerchant(merchant);return needle.length>=2&&(' '+normaliseMerchant(name)+' ').includes(' '+needle+' ');}
export function applyAutoTagRules<T extends Transaction>(rows:T[],rules:AutoTagRule[],eligible?:Set<string>):T[]{
 return rows.map(row=>{
  if(row.tagId!=='uncategorised'||row.manualTag||row.transferId||row.bankMovement||eligible&&!eligible.has(row.id))return row;
  const matches=rules.filter(rule=>rule.enabled&&merchantMatches(row.name,rule.merchant)).sort((a,b)=>normaliseMerchant(b.merchant).length-normaliseMerchant(a.merchant).length);
  if(!matches.length)return row;const top=matches[0];if(matches.some(r=>normaliseMerchant(r.merchant).length===normaliseMerchant(top.merchant).length&&r.tagId!==top.tagId))return row;
  return {...row,tagId:top.tagId,tagRuleId:top.id};
 });
}
