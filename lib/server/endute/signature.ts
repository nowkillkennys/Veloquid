import {createHmac,timingSafeEqual} from 'node:crypto';
export const WEBHOOK_TOLERANCE_SECONDS=300;
export type SignatureProblem='malformed'|'stale'|'mismatch';
// Endute signs "{timestamp}.{raw body}" with HMAC-SHA256 (hex) and sends `v1=<hex>`. The raw bytes must be used, not
// re-serialised JSON. Several space/comma separated candidates are accepted (secret rotation); any match passes.
export type KeyVariant='raw'|'unprefixed'|'base64';
// The docs say only "keyed with the secret"; providers using whsec_ secrets differ (whole string, the part after the prefix, or that part
// base64-decoded). All three derive from the same secret, so accepting any of them does not weaken verification.
export function keyVariants(secret:string):Array<{variant:KeyVariant;key:Buffer}>{
 const out:Array<{variant:KeyVariant;key:Buffer}>=[{variant:'raw',key:Buffer.from(secret,'utf8')}];
 const rest=secret.startsWith('whsec_')?secret.slice(6):'';
 if(rest){out.push({variant:'unprefixed',key:Buffer.from(rest,'utf8')});if(/^[A-Za-z0-9+/_-]+={0,2}$/.test(rest)){const b=Buffer.from(rest.replace(/-/g,'+').replace(/_/g,'/'),'base64');if(b.length>=16)out.push({variant:'base64',key:b});}}
 return out;
}
export function verifyWebhookSignature(input:{secret:string;timestamp:string|null;signature:string|null;rawBody:string;id?:string|null;nowMs?:number;toleranceSeconds?:number}):{ok:true;variant:KeyVariant;payload?:string}|{ok:false;reason:SignatureProblem}{
 const {secret,timestamp,signature,rawBody}=input;
 if(!secret||!timestamp||!signature||!/^\d{1,13}$/.test(timestamp))return {ok:false,reason:'malformed'};
 let seconds=Number(timestamp);if(seconds>1e12)seconds=Math.floor(seconds/1000);
 const now=(input.nowMs??Date.now())/1000;
 if(!Number.isFinite(seconds)||Math.abs(now-seconds)>(input.toleranceSeconds??WEBHOOK_TOLERANCE_SECONDS))return {ok:false,reason:'stale'};
 const candidates=signature.split(/[\s,]+/).filter(s=>s.startsWith('v1=')).map(s=>s.slice(3)).filter(s=>/^[a-f0-9]{64}$/i.test(s));
 if(!candidates.length||candidates.length>5)return {ok:false,reason:'malformed'};
 // Signed string: documented as "{timestamp}.{body}"; also accept the common "{id}.{timestamp}.{body}" form (id = Endute-Webhook-Id).
 const payloads:Array<[string,string]>=[['ts.body',`${timestamp}.${rawBody}`]];
 if(input.id&&/^[A-Za-z0-9_.:-]{1,128}$/.test(input.id))payloads.push(['id.ts.body',`${input.id}.${timestamp}.${rawBody}`]);
 let matched:{variant:KeyVariant;payload:string}|null=null;
 for(const {variant,key} of keyVariants(secret))for(const [name,payload] of payloads){
  const expected=createHmac('sha256',key).update(payload).digest();
  for(const hex of candidates){const given=Buffer.from(hex,'hex');if(given.length===expected.length&&timingSafeEqual(given,expected)&&!matched)matched={variant,payload:name};}
 }
 return matched?{ok:true,variant:matched.variant,...(matched.payload==='ts.body'?{}:{payload:matched.payload})}:{ok:false,reason:'mismatch'};
}
