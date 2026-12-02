import {NextResponse} from 'next/server';
import {open,seal,type Envelope} from '../encryption';
import {appOrigin,cookieOptions,HttpError} from '../http';
import {returnSchema,type MonzoReturn} from './oauth';
export const returnCookie=()=>appOrigin().protocol==='https:'?'__Host-veloquid_monzo_return':'veloquid_monzo_return';
const context=()=>`veloquid:monzo-return:v1:${appOrigin().origin}`;
export function decodeMonzoReturn(value:string):MonzoReturn{if(value.length>3500||!/^[A-Za-z0-9_-]+$/.test(value))throw new HttpError(400,'Monzo return is invalid');const data=returnSchema.parse(open<MonzoReturn>(JSON.parse(Buffer.from(value,'base64url').toString('utf8')) as Envelope,context()));if(Date.parse(data.expiresAt)<=Date.now())throw new HttpError(400,'Monzo return expired. Authorise again.');return data;}
export function clearMonzoReturn(response:NextResponse){response.cookies.set(returnCookie(),'',{...cookieOptions(),maxAge:0});return response;}
export function captureMonzoReturn(request:Request){
 const url=new URL(request.url);if(url.search.length>1800)throw new HttpError(400,'Monzo return is invalid');
 const params=url.searchParams;for(const key of params.keys())if(!['code','state','error'].includes(key)||params.getAll(key).length!==1)throw new HttpError(400,'Monzo return is invalid');
 const code=params.get('code'),error=params.get('error');if(Boolean(code)===Boolean(error))throw new HttpError(400,'Monzo return is invalid');
 const data=returnSchema.parse({code,state:params.get('state'),error:error?(error==='access_denied'?'access_denied':'cancelled'):null,expiresAt:new Date(Date.now()+300000).toISOString()});
 const envelope=Buffer.from(JSON.stringify(seal(data,context()))).toString('base64url');if(envelope.length>3500)throw new HttpError(400,'Monzo return is invalid');
 const response=NextResponse.redirect(new URL('/monzo/return',appOrigin()),303);response.headers.set('Cache-Control','no-store');response.headers.set('Referrer-Policy','no-referrer');response.cookies.set(returnCookie(),envelope,{...cookieOptions(),maxAge:300});return response;
}
