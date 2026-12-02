import {z} from 'zod';
import type {Transaction} from '../server/ledger-storage';
export const autoTagRuleSchema=z.object({id:z.string().uuid(),merchant:z.string().trim().min(2).max(80),tagId:z.string().min(1).max(64),enabled:z.boolean(),displayName:z.string().trim().min(1).max(80).optional(),excludeFromReports:z.boolean().optional()}).strict();
export type AutoTagRule=z.infer<typeof autoTagRuleSchema>;
export const normaliseMerchant=(value:string)=>value.normalize('NFKC').toLocaleLowerCase('en-GB').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
export function merchantMatches(name:string,merchant:string){const needle=normaliseMerchant(merchant);return needle.length>=2&&(' '+normaliseMerchant(name)+' ').includes(' '+needle+' ');}
export function applyAutoTagRules<T extends Transaction>(rows:T[],rules:AutoTagRule[],eligible?:Set<string>):T[]{
 // A rule may also rename matching entries (displayName), e.g. a bank reference
 // shown as the payee. Renames apply to the same eligible rows; tags still
 // only fill rows that are Uncategorised and not manually chosen. A rule with
 // tagId 'uncategorised' only renames.
 return rows.map(row=>{
  if(row.transferId||row.bankMovement||eligible&&!eligible.has(row.id))return row;
  const matches=rules.filter(rule=>rule.enabled&&merchantMatches(row.name,rule.merchant)).sort((a,b)=>normaliseMerchant(b.merchant).length-normaliseMerchant(a.merchant).length);
  if(!matches.length)return row;
  let next=row;const renamer=matches.find(r=>r.displayName);if(renamer&&row.name!==renamer.displayName)next={...row,name:renamer.displayName!};
  // Savings/investment transfers (e.g. to an ISA) can be marked as not spending.
  if(matches.some(r=>r.excludeFromReports)&&!next.excludeFromReports)next={...next,excludeFromReports:true};
  if(row.tagId!=='uncategorised'||row.manualTag)return next;
  const taggers=matches.filter(r=>r.tagId!=='uncategorised');if(!taggers.length)return next;const top=taggers[0];if(taggers.some(r=>normaliseMerchant(r.merchant).length===normaliseMerchant(top.merchant).length&&r.tagId!==top.tagId))return next;
  return {...next,tagId:top.tagId,tagRuleId:top.id};
 });
}
