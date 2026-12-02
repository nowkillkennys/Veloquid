import {forOwner} from './db';
import {loadLedger,storeLedger,type Transaction} from './ledger-storage';
import {presentMonzoTransactions} from './monzo/presentation';
// One-off explicit action: earlier Monzo imports saved known pot movements
// before they defaulted to report exclusion. Only rows that the exact
// pot-ID + parent-account match identifies as pot movements, and that are
// still included in reports, are changed. Amounts, dates, tags, notes,
// balances, names and every other row are untouched.
function eligible(saved:Transaction[],presented:Transaction[]){
 return saved.map((row,i)=>presented[i]?.id===row.id&&presented[i].bankMovement?.kind==='pot_transfer'&&!row.transferId&&!row.affectsBalance&&row.excludeFromReports!==true);
}
export async function previewPotReportExclusion(owner:string){
 return forOwner(owner,async c=>{const ledger=await loadLedger(c,owner),flags=eligible(ledger.transactions,await presentMonzoTransactions(c,owner,ledger.transactions));return {ledgerVersion:ledger.version,eligibleCount:flags.filter(Boolean).length};});
}
export async function applyPotReportExclusion(owner:string,ledgerVersion:number){
 return forOwner(owner,async c=>{
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['planning:'+owner]);
  const ledger=await loadLedger(c,owner);if(ledger.version!==ledgerVersion)throw Error('Transactions changed since the preview. Preview again.');
  const flags=eligible(ledger.transactions,await presentMonzoTransactions(c,owner,ledger.transactions)),changed=flags.filter(Boolean).length;
  if(!changed)return {excludedCount:0,ledgerVersion:ledger.version};
  const transactions=ledger.transactions.map((row,i)=>flags[i]?{...row,excludeFromReports:true}:row);
  return {excludedCount:changed,ledgerVersion:await storeLedger(c,owner,ledger.version,transactions,ledger.snapshots)};
 });
}
