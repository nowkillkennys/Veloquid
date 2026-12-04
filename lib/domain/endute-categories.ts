// Maps Endute enrichment categories onto Veloquid tags. Built-in tags where they exist; others use (or create) a custom
// tag of the same name. `overrides` is the user's editable mapping (category -> tag name, "Uncategorised" = leave alone).
export type CategoryTarget={tagId:string}|{name:string;icon:string;color:string};
const key=(v:string)=>v.normalize('NFKC').toLocaleLowerCase('en-GB').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
const builtin:Record<string,string>={groceries:'tag-2','eating out':'tag-5',restaurants:'tag-5','restaurants and bars':'tag-5',transport:'tag-3',bills:'tag-4','bills and utilities':'tag-4',utilities:'tag-4',shopping:'tag-6'};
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
export function enduteCategoryTarget(category:string|null|undefined,amountMinor:string,overrides:Record<string,string>={}):CategoryTarget|null{
 if(!category)return null;const k=key(category);if(!k)return null;
 const over=Object.entries(overrides).find(([o])=>key(o)===k)?.[1];
 if(over!==undefined){const name=over.trim();if(!name||name.toLocaleLowerCase('en-GB')==='uncategorised')return null;return {name,icon:'money.svg',color:'#78909c'};}
 if(k==='income')return BigInt(amountMinor)>0n?{tagId:'tag-0'}:null;
 if(builtin[k])return {tagId:builtin[k]};
 return custom[k]??null;
}
