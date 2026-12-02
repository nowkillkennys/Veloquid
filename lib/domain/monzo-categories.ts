// Maps Monzo's own transaction categories onto Veloquid tags. Built-in tags
// are used where they exist; other well-known Monzo categories use (or create)
// a custom tag of the same name. general/transfers/savings and custom Monzo
// categories stay Uncategorised so the user decides.
export type CategoryTarget={tagId:string}|{name:string;icon:string;color:string};
const builtin:Record<string,string>={groceries:'tag-2',eating_out:'tag-5',transport:'tag-3',bills:'tag-4',shopping:'tag-6'};
const custom:Record<string,{name:string;icon:string;color:string}>={
 entertainment:{name:'Entertainment',icon:'gifts.svg',color:'#ab47bc'},
 holidays:{name:'Holidays',icon:'luggage.svg',color:'#26a69a'},
 personal_care:{name:'Personal care',icon:'shopping.svg',color:'#ec407a'},
 family:{name:'Family',icon:'home.svg',color:'#8d6e63'},
 charity:{name:'Charity',icon:'gifts.svg',color:'#66bb6a'},
 gifts:{name:'Gifts',icon:'gifts.svg',color:'#ef5350'},
 finances:{name:'Finances',icon:'money.svg',color:'#5c6bc0'},
 cash:{name:'Cash',icon:'money.svg',color:'#78909c'},
 expenses:{name:'Expenses',icon:'money.svg',color:'#ffa726'},
};
export function monzoCategoryTarget(category:string|undefined,amountMinor:string):CategoryTarget|null{
 if(!category)return null;
 if(category==='income')return BigInt(amountMinor)>0n?{tagId:'tag-0'}:null;
 if(builtin[category])return {tagId:builtin[category]};
 return custom[category]??null;
}
