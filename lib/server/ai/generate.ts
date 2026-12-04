import type {ZodType} from 'zod';
import {constants} from 'node:fs';
import {open} from 'node:fs/promises';
import {HttpError} from '../http';
import {aiModel} from '../insights/snapshot';
import {reserveAiAttempt} from '../insights/usage';
import type {AiRequestMeta} from '@/lib/ai/routes';
/** Payload cap for the automatic features (the legacy consent-gated explain flow keeps its 8000-byte cap). */
export const AI_PAYLOAD_CAP_BYTES=32000;
export type AiFeature='ask'|'insights'|'statement'|'sort'|'outgoings';
/** An unprotected PDF sent inline to Gemini for statement reading (held in memory for the request only). */
export interface AiFile{data:Buffer;mediaType:'application/pdf'}
export interface GenerateOptions{maxOutputTokens:number;/** Simpler schema sent to Gemini when the strict one is too complex for structured output ("too many states"); the reply is still validated against the strict schema. */modelSchema?:ZodType<unknown>;/** Statement reading only; default 15000. */timeoutMs?:number;/** Prompt-text cap in bytes; default AI_PAYLOAD_CAP_BYTES. */payloadCap?:number;file?:AiFile}
const KEEP=20;
/** Automatic features get their own daily sub-caps (in memory, per owner and UTC day; reset on restart) inside the shared DB cap of 10, so they cannot use up Ask/Explain. */
export const AI_FEATURE_DAILY_CAPS:Partial<Record<AiFeature,number>>={insights:3,statement:4};
const capStore=globalThis as unknown as {__veloquidAiFeatureUse?:Map<string,number>};
const featureUse=()=>(capStore.__veloquidAiFeatureUse??=new Map());
export const clearAiFeatureUse=()=>featureUse().clear();
const featureKey=(owner:string,feature:AiFeature,at:Date)=>`${owner}|${feature}|${at.toISOString().slice(0,10)}`;
const store=globalThis as unknown as {__veloquidAiRecent?:Map<string,AiRequestMeta[]>};
const recent=()=>(store.__veloquidAiRecent??=new Map());
/** Metadata only (time, feature, ok): never a prompt or a response. In memory, per owner, last 20. */
export function recentAiRequests(owner:string):AiRequestMeta[]{return [...(recent().get(owner)??[])].reverse();}
export function recordAiRequest(owner:string,feature:AiFeature,ok:boolean,at=new Date()){
 const list=recent().get(owner)??[];list.push({at:at.toISOString(),feature,ok});
 recent().set(owner,list.slice(-KEEP));
}
export async function readGeminiKey():Promise<string>{
 const file=await open('/run/secrets/gemini_api_key',constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const info=await file.stat();
  if(!info.isFile()||info.uid!==process.getuid?.()||info.nlink!==1||(info.mode&0o077)||info.size<20||info.size>4096)throw new Error('Invalid credential file');
  const bytes=Buffer.alloc(4097),read=await file.read(bytes,0,bytes.length,0);const key=bytes.subarray(0,read.bytesRead).toString('utf8');bytes.fill(0);
  if(!/^[\x21-\x7e]{20,4096}$/.test(key))throw new Error('Invalid credential');
  return key;
 }finally{await file.close();}
}
export interface GenerateDeps{reserve?:typeof reserveAiAttempt;call?:(system:string,prompt:string,schema:ZodType<unknown>,maxOutputTokens:number,signal:AbortSignal,file?:AiFile)=>Promise<unknown>;now?:()=>Date}
async function googleCall(system:string,prompt:string,schema:ZodType<unknown>,maxOutputTokens:number,signal:AbortSignal,file?:AiFile){
 const key=await readGeminiKey();
 const [{generateText,Output},{createGoogle}]=await Promise.all([import('ai'),import('@ai-sdk/google')]);
 const {output}=await generateText({model:createGoogle({apiKey:key})(aiModel),maxRetries:0,maxOutputTokens,abortSignal:signal,system,output:Output.object({schema}),...(file?{messages:[{role:'user' as const,content:[{type:'text' as const,text:prompt},{type:'file' as const,data:file.data,mediaType:file.mediaType}]}]}:{prompt})});
 return output;
}
/** One Gemini request: no tools, no retries, 15 s abort (30 s for statement reading), one in flight and a daily cap per owner, output validated against `schema`.
 * The caller must already have passed the gate (`requireAi`). `deps` exists so tests can stub generation. */
export async function generateJson<T>(owner:string,feature:AiFeature,systemText:string,payload:unknown,schema:ZodType<T>,options:GenerateOptions,deps:GenerateDeps={}):Promise<T>{
 const prompt=JSON.stringify(payload);
 if(Buffer.byteLength(prompt,'utf8')>(options.payloadCap??AI_PAYLOAD_CAP_BYTES))throw new HttpError(413,'Your data summary is too large for AI.');
 const cap=AI_FEATURE_DAILY_CAPS[feature],capKey=featureKey(owner,feature,deps.now?.()??new Date());
 if(cap!==undefined&&(featureUse().get(capKey)??0)>=cap)throw new HttpError(429,`The automatic ${feature==='insights'?'insight':'statement'} allowance for today (${cap} requests) is used, so the rest of today's AI requests stay free for Ask and Explain.`);
 const release=await (deps.reserve??reserveAiAttempt)(owner);
 if(cap!==undefined){const u=featureUse();u.set(capKey,(u.get(capKey)??0)+1);for(const k of u.keys())if(!k.endsWith(capKey.slice(-10)))u.delete(k);}
 try{
  const output=await (deps.call??googleCall)(systemText,prompt,options.modelSchema??(schema as ZodType<unknown>),options.maxOutputTokens,AbortSignal.timeout(options.timeoutMs??15000),options.file);
  const parsed=schema.safeParse(output);
  if(!parsed.success)throw new Error('unsupported output');
  recordAiRequest(owner,feature,true,deps.now?.());
  return parsed.data;
 }catch(error){
  recordAiRequest(owner,feature,false,deps.now?.());
  // Google reports temporary overload as 503/429; say so (no provider text is passed through).
  const status=(error as {statusCode?:number})?.statusCode;
  if(status===503||status===429)throw new HttpError(503,'Gemini is busy right now. Try again in a minute. Nothing was changed.');
  throw new HttpError(502,'AI could not answer right now. Nothing was changed.');
 }finally{try{await release();}catch{/* lease expires by itself */}}
}
