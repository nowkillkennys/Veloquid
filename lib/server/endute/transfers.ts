// Explicit transfer rules (plan 3.5 a-e). Pure and deterministic.
//  a) opposite amounts between two linked accounts, within 3 days, unique match with evidence -> one transfer pair
//     (both legs excluded from spending/income).
//  b) a credit-card repayment is the same pairing (the card's purchases are already spending).
//  c) interest, fees and charges are never paired: they stay costs.
//  d) ambiguous or one-sided matches are never auto-paired; they are flagged for review.
//  e) rows the user already decided (tagged, excluded, transfers) are never touched.
export interface TransferRow {ledgerId:string;endAccountId:string;accountType:string;accountName:string;institution:string;masked:string|null;amountMinor:string;date:string;text:string;isNew:boolean;locked:boolean}
export interface TransferResult {pairs:[string,string][];flags:{ledgerId:string;reason:'ambiguous'|'one_sided'}[];/** Rows with no partner leg that are clearly transfers (card/loan repayments received; internal savings moves): excluded from reports and also flagged one_sided. */excluded:string[]}
const COST=/\b(interest|fees?|charges?|overdraft|penalty|penalties)\b/i;
const HINT=/\b(transfer|trf|tfr|own account|to savings|from savings|repayment|card payment|payment thank you|payment received|thank you|direct debit payment|credit card|standing order)\b/i;
// Money received on a card/loan that repays it. Never income, even with no partner leg.
const REPAYMENT=/\b(payment received|thank you|direct debit payment|repayment|card payment)\b/i;
// Wording that only ever describes moving money between the person's own accounts.
const INTERNAL=/\b(internal transfer|standing order\b.*\bsavings|savings\b.*\bstanding order|to savings|from savings|own account)\b/i;
// Current/savings movements that name a transfer but have no partner yet. Excluded (and flagged) when the move is clearly
// internal: on a savings account, or with INTERNAL wording, or naming another linked account. Otherwise only flagged, so
// "Transfer to <someone>" on a current account stays as spending.
const TRANSFER_WORDING=/\b(transfer (to|from)|internal transfer|standing order\b.*\bsavings|savings\b.*\bstanding order|to savings|from savings|own account)\b/i;
const day=(d:string)=>Date.parse(d+'T12:00:00Z')/86400000;
const norm=(v:string)=>v.toLocaleLowerCase('en-GB').replace(/[^a-z0-9]+/g,' ').trim();
const tail=(m:string|null)=>{const d=(m??'').replace(/\D/g,'');return d.length>=4?d.slice(-4):null;};
function mentions(from:TransferRow,other:TransferRow){
 const t=norm(from.text);if(!t)return false;
 const names=[other.accountName,other.institution].map(norm).filter(n=>n.length>=4);
 if(names.some(n=>t.includes(n)))return true;
 const last=tail(other.masked);return Boolean(last&&t.includes(last));
}
export function classifyTransfers(rows:TransferRow[]):TransferResult{
 const eligible=rows.filter(r=>!r.locked&&!COST.test(r.text)&&BigInt(r.amountMinor)!==0n);
 const candidates=(a:TransferRow)=>eligible.filter(b=>b.ledgerId!==a.ledgerId&&b.endAccountId!==a.endAccountId&&BigInt(b.amountMinor)===-BigInt(a.amountMinor)&&Math.abs(day(b.date)-day(a.date))<=3);
 const used=new Set<string>(),pairs:[string,string][]=[],flags=new Map<string,'ambiguous'|'one_sided'>(),excluded:string[]=[];
 for(const a of eligible.filter(r=>r.isNew)){
  if(used.has(a.ledgerId)||flags.has(a.ledgerId))continue;
  const options=candidates(a).filter(b=>!used.has(b.ledgerId));
  if(options.length===0){
   const debt=a.accountType==='credit_card'||a.accountType==='loan';
   if(debt&&BigInt(a.amountMinor)>0n&&REPAYMENT.test(a.text)){excluded.push(a.ledgerId);flags.set(a.ledgerId,'one_sided');}
   else if(!debt){
    const named=rows.some(o=>o.endAccountId!==a.endAccountId&&mentions(a,o));
    const internal=INTERNAL.test(a.text)||named||(a.accountType==='savings'&&TRANSFER_WORDING.test(a.text));
    if(internal){excluded.push(a.ledgerId);flags.set(a.ledgerId,'one_sided');}
    else if(TRANSFER_WORDING.test(a.text))flags.set(a.ledgerId,'one_sided');
   }
   continue;
  }
  if(options.length>1){flags.set(a.ledgerId,'ambiguous');continue;}
  const b=options[0];
  if(candidates(b).filter(x=>!used.has(x.ledgerId)).length!==1){flags.set(a.ledgerId,'ambiguous');if(b.isNew)flags.set(b.ledgerId,'ambiguous');continue;}
  const evidence=a.date===b.date||mentions(a,b)||mentions(b,a)||HINT.test(a.text)||HINT.test(b.text);
  if(!evidence){flags.set(a.ledgerId,'ambiguous');if(b.isNew)flags.set(b.ledgerId,'ambiguous');continue;}
  used.add(a.ledgerId);used.add(b.ledgerId);pairs.push([a.ledgerId,b.ledgerId]);
 }
 return {pairs,flags:[...flags].filter(([id])=>!used.has(id)).map(([ledgerId,reason])=>({ledgerId,reason})),excluded:excluded.filter(id=>!used.has(id))};
}
/** True for rows that may be one leg of a transfer: transfer-like wording, or an opposite-amount candidate on another linked
 * account within 3 days. Such rows are never given an Endute category, so a later run can still pair them. */
export function looksLikeTransfer(a:TransferRow,rows:TransferRow[]):boolean{
 if(COST.test(a.text))return false;
 if(HINT.test(a.text))return true;
 return rows.some(b=>b.ledgerId!==a.ledgerId&&b.endAccountId!==a.endAccountId&&!COST.test(b.text)&&BigInt(b.amountMinor)===-BigInt(a.amountMinor)&&BigInt(a.amountMinor)!==0n&&Math.abs(day(b.date)-day(a.date))<=3);
}
