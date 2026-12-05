// Maps Endute enrichment categories onto Veloquid tags. Endute categories are two-level paths such as
// "Food & Dining > Groceries". Resolution order: the user's override (full path, then parent), the built-in full-path
// table, the built-in parent table, then Uncategorised. Built-in tags are used by id (Income tag-0, Home tag-1,
// Groceries tag-2, Transport tag-3, Bills tag-4, Eating out tag-5, Shopping tag-6); an override names a tag
// ("Uncategorised" = leave alone) and a missing name creates a custom tag.
export type CategoryTarget={tagId:string}|{name:string;icon:string;color:string};
const part=(v:string)=>v.normalize('NFKC').toLocaleLowerCase('en-GB').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
const path=(v:string)=>v.split('>').map(part).filter(Boolean);
const INCOME='tag-0',HOME='tag-1',GROCERIES='tag-2',TRANSPORT='tag-3',BILLS='tag-4',EATING='tag-5',SHOPPING='tag-6';
const fullPath:Record<string,string>={'food and dining > groceries':GROCERIES};
const parent:Record<string,string>={'food and dining':EATING,transportation:TRANSPORT,subscriptions:BILLS,'bills and utilities':BILLS,insurance:BILLS,taxes:BILLS,shopping:SHOPPING,'home and garden':HOME};
// Income-like parents: only for money coming in. "Other Income" is never applied on credit cards (refunds/repayments look alike).
const incomeParents=new Set(['wages and salary','investment income','other income','income']);
// Single-level categories (older/other providers' wording).
const flat:Record<string,string>={groceries:GROCERIES,'eating out':EATING,restaurants:EATING,transport:TRANSPORT,bills:BILLS,utilities:BILLS,shopping:SHOPPING};
const custom:Record<string,{name:string;icon:string;color:string}>={
 entertainment:{name:'Entertainment',icon:'gifts.svg',color:'#ab47bc'},
 holidays:{name:'Holidays',icon:'luggage.svg',color:'#26a69a'},travel:{name:'Holidays',icon:'luggage.svg',color:'#26a69a'},
 'personal care':{name:'Personal care',icon:'shopping.svg',color:'#ec407a'},
 family:{name:'Family',icon:'home.svg',color:'#8d6e63'},charity:{name:'Charity',icon:'gifts.svg',color:'#66bb6a'},gifts:{name:'Gifts',icon:'gifts.svg',color:'#ef5350'},
 finances:{name:'Finances',icon:'money.svg',color:'#5c6bc0'},
};
/** Categories are only trusted when Endute says a rule/curated/bank assigned them, or its confidence is at least 0.8. */
export function categoryTrusted(e:{source?:string|null;confidence?:number|null}|null|undefined){
 if(!e)return false;return ['rule','curated','bank'].includes(String(e.source))||(typeof e.confidence==='number'&&e.confidence>=0.8);
}
export function enduteCategoryTarget(category:string|null|undefined,amountMinor:string,overrides:Record<string,string>={},accountType?:string):CategoryTarget|null{
 if(!category)return null;const p=path(category);if(!p.length)return null;
 const full=p.join(' > '),top=p[0],incoming=BigInt(amountMinor)>0n;
 const entry=(k:string)=>Object.entries(overrides).find(([o])=>path(o).join(' > ')===k)?.[1];
 const over=entry(full)??entry(top);
 if(over!==undefined){const name=over.trim();if(!name||name.toLocaleLowerCase('en-GB')==='uncategorised')return null;return {name,icon:'money.svg',color:'#78909c'};}
 if(fullPath[full])return {tagId:fullPath[full]};
 if(incomeParents.has(top)){if(!incoming)return null;if(top==='other income'&&accountType==='credit_card')return null;return {tagId:INCOME};}
 if(parent[top]&&p.length>1)return {tagId:parent[top]};
 if(p.length===1){if(flat[top])return {tagId:flat[top]};if(parent[top])return {tagId:parent[top]};return custom[top]??null;}
 return null;
}
