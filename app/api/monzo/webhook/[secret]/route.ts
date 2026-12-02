import {NextResponse} from 'next/server';
import {handleMonzoWebhook,webhookSecretMatches} from '@/lib/server/monzo/webhook';
export const runtime='nodejs';
const notFound=()=>new NextResponse(null,{status:404});
// Public endpoint for Monzo's unsigned webhook deliveries (see lib/server/monzo/webhook.ts).
export async function POST(request:Request,{params}:{params:Promise<{secret:string}>}){
 const {secret}=await params;if(!webhookSecretMatches(secret))return notFound();
 if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return new NextResponse(null,{status:415});
 const text=await request.text();if(text.length>65536)return new NextResponse(null,{status:413});
 let body:unknown;try{body=JSON.parse(text);}catch{return new NextResponse(null,{status:400});}
 // Reply quickly; the refresh is bounded and records its own outcome.
 const work=handleMonzoWebhook(body).catch(()=>({error:true}));
 await Promise.race([work,new Promise(resolve=>setTimeout(resolve,8000))]);
 return NextResponse.json({});
}
export function GET(){return notFound();}
