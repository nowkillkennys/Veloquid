// Exact decimal -> integer pence. Never uses floating point.
export class MoneyError extends Error {constructor(){super('Invalid money amount');}}
function split(value:string,maxDp:number){
 const m=/^(-?)(\d{1,10})(?:\.(\d{1,12}))?$/.exec(value);if(!m)throw new MoneyError();
 const frac=m[3]??'';if(frac.length>maxDp&&/[1-9]/.test(frac.slice(maxDp)))return {negative:m[1]==='-',whole:m[2],frac,over:true};
 return {negative:m[1]==='-',whole:m[2],frac,over:false};
}
const withSign=(neg:boolean,n:bigint)=>(neg&&n!==0n?-n:n).toString();
/** Transaction amounts: at most two significant decimal places (trailing zeros allowed); anything finer is invalid. */
export function transactionMinor(value:string):string{
 const s=split(value,2);if(s.over)throw new MoneyError();
 return withSign(s.negative,BigInt(s.whole+s.frac.slice(0,2).padEnd(2,'0')));
}
export interface RoundedMinor {minor:string;rounded:boolean;original:string}
/** Balances carry up to four decimals: round half up (magnitude) to pence and record that rounding happened. */
export function balanceMinor(value:string):RoundedMinor{
 const m=/^(-?)(\d{1,10})(?:\.(\d{1,4}))?$/.exec(value);if(!m)throw new MoneyError();
 const frac=(m[3]??'').padEnd(4,'0'),pence=BigInt(m[2]+frac.slice(0,2)),rest=Number(frac.slice(2)),up=rest>=50;
 return {minor:withSign(m[1]==='-',pence+(up?1n:0n)),rounded:rest!==0,original:value};
}
/** Endute reports a card balance as negative when money is owed; Veloquid stores debt accounts as a positive amount owed. */
export function storedBalance(accountType:string,signedMinor:string):string{
 const n=BigInt(signedMinor);
 // Negative = owed -> positive stored. An in-credit card/loan (positive from Endute) is stored negative, not hidden as 0.
 if(accountType==='credit_card'||accountType==='loan')return (-n).toString();
 return n.toString();
}
