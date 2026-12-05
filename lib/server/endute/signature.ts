import {createHmac,timingSafeEqual} from 'node:crypto';
export const WEBHOOK_TOLERANCE_SECONDS=300;
export type SignatureProblem='malformed'|'stale'|'mismatch';
// Endute signs "{timestamp}.{raw body}" with HMAC-SHA256 (hex) and sends `v1=<hex>`. The raw bytes must be used, not
// re-serialised JSON. Several space/comma separated candidates are accepted (secret rotation); any match passes.
export function verifyWebhookSignature(input:{secret:string;timestamp:string|null;signature:string|null;rawBody:string;nowMs?:number;toleranceSeconds?:number}):{ok:true}|{ok:false;reason:SignatureProblem}{
 const {secret,timestamp,signature,rawBody}=input;
 if(!secret||!timestamp||!signature||!/^\d{1,13}$/.test(timestamp))return {ok:false,reason:'malformed'};
 let seconds=Number(timestamp);if(seconds>1e12)seconds=Math.floor(seconds/1000);
 const now=(input.nowMs??Date.now())/1000;
 if(!Number.isFinite(seconds)||Math.abs(now-seconds)>(input.toleranceSeconds??WEBHOOK_TOLERANCE_SECONDS))return {ok:false,reason:'stale'};
 const candidates=signature.split(/[\s,]+/).filter(s=>s.startsWith('v1=')).map(s=>s.slice(3)).filter(s=>/^[a-f0-9]{64}$/i.test(s));
 if(!candidates.length||candidates.length>5)return {ok:false,reason:'malformed'};
 const expected=createHmac('sha256',secret).update(`${timestamp}.${rawBody}`).digest();
 let match=false;
 for(const hex of candidates){const given=Buffer.from(hex,'hex');if(given.length===expected.length&&timingSafeEqual(given,expected))match=true;}
 return match?{ok:true}:{ok:false,reason:'mismatch'};
}
