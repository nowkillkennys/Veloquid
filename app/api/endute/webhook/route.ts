import {NextResponse} from 'next/server';
import {handleEnduteWebhook} from '@/lib/server/endute/webhook';
export const runtime='nodejs';
const empty=(status:number)=>new NextResponse(null,{status});
const MAX=65536;
// Reads at most MAX bytes; null when the declared or streamed size is larger (the body is never buffered past the cap).
async function readCapped(request:Request):Promise<string|null>{
 const declared=request.headers.get('content-length');if(declared&&(!/^\d+$/.test(declared)||Number(declared)>MAX))return null;
 const reader=request.body?.getReader();if(!reader)return '';
 const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>MAX){await reader.cancel();return null;}chunks.push(r.value);}}finally{reader.releaseLock();}
 return Buffer.concat(chunks).toString('utf8');
}
// Public endpoint for Endute's signed webhooks. Returns 2xx only after the job is durably stored. No redirects, ever.
export async function POST(request:Request){
 const raw=await readCapped(request);if(raw===null)return empty(413);
 const r=await handleEnduteWebhook({raw,timestamp:request.headers.get('endute-webhook-timestamp'),signature:request.headers.get('endute-webhook-signature'),id:request.headers.get('endute-webhook-id')});
 return r.body?NextResponse.json(r.body,{status:r.status}):empty(r.status);
}
export function GET(){return empty(404);}
