import type {Transaction} from '../server/ledger-storage';
export function monzoAccountLabel(name:string,type:string){
 if(!/^(?:user|acc|pot)_[A-Za-z0-9_]+$/.test(name.trim()))return name;
 return type==='uk_retail_joint'?'Monzo joint account':['uk_retail','current'].includes(type)?'Monzo current account':type==='savings'?'Monzo pot':'Monzo account';
}
export function potMovement(tx:{accountId:string;description:string;amountMinor:string},pots:{id:string;parentId:string;name:string}[]){
 const matches=pots.filter(p=>p.id===tx.description.trim()&&p.parentId===tx.accountId);
 if(matches.length!==1)return null;
 const potName=matches[0].name,amount=BigInt(tx.amountMinor);
 return {potName,potId:matches[0].id,name:`${amount<0n?'To pot':amount>0n?'From pot':'Pot movement'} · ${potName}`.slice(0,80)};
}
export function decoratePotPosting<T extends Transaction>(row:T,original:string,info:{potName:string;name:string;potAccountId?:string}){
 return {...row,name:row.name===original||row.name===original.slice(0,80)?info.name:row.name,bankMovement:{kind:'pot_transfer' as const,potName:info.potName,...(info.potAccountId?{potAccountId:info.potAccountId}:{})}};
}
