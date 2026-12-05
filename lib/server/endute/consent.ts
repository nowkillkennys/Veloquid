// Consent-renewal reminders: one per institution and renewal date at 7 days and again at 1 day.
const days=(a:string,b:string)=>Math.round((Date.parse(b.slice(0,10)+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000);
export function consentReminders(accounts:{institution:string;consentRenewalDue:string|null;sandbox?:boolean}[],today:string):{key:string;body:string;daysLeft:number}[]{
 const out:{key:string;body:string;daysLeft:number}[]=[],seen=new Set<string>();
 for(const a of accounts){
  if(!a.consentRenewalDue||a.sandbox)continue;const due=a.consentRenewalDue.slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(due))continue;
  const left=days(today,due);if(left<0||left>7)continue;const tier=left<=1?'1':'7',key=`consent:${a.institution.slice(0,60)}:${due}:${tier}`.slice(0,190);
  if(seen.has(key))continue;seen.add(key);
  out.push({key,daysLeft:left,body:`${a.institution.slice(0,40)}: renew access in Endute by ${due}.`});
 }
 return out;
}
