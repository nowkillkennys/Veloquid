// Cryptographic verifier only; no public receiver is enabled or registered.
import { createHash, createPublicKey, timingSafeEqual, verify, type JsonWebKey } from "node:crypto";
import { providerRequest, record, string, ProviderError } from "./transport";
export async function verifyPlaidWebhook(input:{
  token:string; body:Uint8Array; clientId:string; secret:string;
  environment:"sandbox"|"production"; signal:AbortSignal;
}):Promise<void> {
  if(input.body.byteLength>65536||input.token.length>8192)throw new ProviderError("INVALID_WEBHOOK");
  const parts=input.token.split(".");
  if(parts.length!==3||parts.some(p=>!p||!/^[A-Za-z0-9_-]+$/.test(p)))throw new ProviderError("INVALID_WEBHOOK");
  let header:Record<string,unknown>,payload:Record<string,unknown>;
  try {header=record(JSON.parse(Buffer.from(parts[0],"base64url").toString()));payload=record(JSON.parse(Buffer.from(parts[1],"base64url").toString()));}
  catch {throw new ProviderError("INVALID_WEBHOOK");}
  if(header.alg!=="ES256"||typeof payload.iat!=="number"||!Number.isInteger(payload.iat)||
     Math.abs(Date.now()/1000-payload.iat)>300||typeof payload.request_body_sha256!=="string"||
     !/^[a-f0-9]{64}$/.test(payload.request_body_sha256))throw new ProviderError("INVALID_WEBHOOK");
  const kid=string(header.kid,256),origin=input.environment==="sandbox"?"https://sandbox.plaid.com":"https://production.plaid.com";
  if(!["sandbox","production"].includes(input.environment))throw new ProviderError("INVALID_WEBHOOK");
  const response=record(await providerRequest(new URL("/webhook_verification_key/get",origin),{method:"POST",headers:{"Content-Type":"application/json","Plaid-Version":"2020-09-14"},
    body:JSON.stringify({client_id:input.clientId,secret:input.secret,key_id:kid})},input.signal));
  const key=record(response.key);
  if(key.kid!==kid||key.alg!=="ES256"||key.kty!=="EC"||key.crv!=="P-256"||
    (key.expired_at!==null&&key.expired_at!==undefined&&(!Number.isFinite(Number(key.expired_at))||Number(key.expired_at)<=Date.now()/1000)))
    throw new ProviderError("INVALID_WEBHOOK");
  let valid=false;
  try {valid=verify("sha256",Buffer.from(parts[0]+"."+parts[1]),{key:createPublicKey({key:key as JsonWebKey,format:"jwk"}),dsaEncoding:"ieee-p1363"},Buffer.from(parts[2],"base64url"));}
  catch {throw new ProviderError("INVALID_WEBHOOK");}
  const actual=createHash("sha256").update(input.body).digest(),expected=Buffer.from(payload.request_body_sha256,"hex");
  if(!valid||actual.length!==expected.length||!timingSafeEqual(actual,expected))throw new ProviderError("INVALID_WEBHOOK");
}
