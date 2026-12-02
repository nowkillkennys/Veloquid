import type {PoolClient} from 'pg';
import type {Transaction} from '../ledger-storage';
import {monzoSchemaReady,listMonzoStates} from './storage';
import {potMovement,decoratePotPosting} from '@/lib/domain/monzo-presentation';
// Read-only presentation also repairs the labels of previously saved imports.
// Amounts, account assignments, tags, notes and report decisions are untouched.
export async function presentMonzoTransactions(c:PoolClient,owner:string,transactions:Transaction[]){
 if(!await monzoSchemaReady(c))return transactions;
 const labels=new Map<string,{description:string;accountId:string;providerAccountId:string;pots:{id:string;parentId:string;name:string}[];potAccounts:Map<string,string>}>();
 for(const {data} of await listMonzoStates(c,owner,'connection')){
  const potAccounts=new Map(data.mappings.map(m=>[data.choices.find(ch=>ch.choiceId===m.choiceId)?.providerId??'',m.accountId] as [string,string]));
  const pots=data.choices.filter(p=>p.kind==='pot'&&p.parentProviderId).map(p=>({id:p.providerId,parentId:p.parentProviderId!,name:p.name}));
  for(const source of data.sources){if(!source.ledgerId||source.status!=='booked')continue;const mapping=data.mappings.find(m=>data.choices.find(a=>a.choiceId===m.choiceId)?.providerId===source.providerAccountId);if(mapping)labels.set(source.ledgerId,{description:source.last.description,accountId:mapping.accountId,providerAccountId:source.providerAccountId,pots,potAccounts});}
 }
 return transactions.map(row=>{const entry=labels.get(row.id);if(!entry||row.account!==entry.accountId||row.affectsBalance)return row;
  // The matching pot must belong to the provider current account of this source.
  const info=potMovement({accountId:entry.providerAccountId,description:entry.description,amountMinor:row.amountMinor},entry.pots);return info?decoratePotPosting(row,entry.description,{...info,potAccountId:entry.potAccounts.get(info.potId)}):row;
 });
}
