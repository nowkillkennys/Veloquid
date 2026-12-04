import {NextResponse} from 'next/server';
import {handleEnduteWebhook} from '@/lib/server/endute/webhook';
export const runtime='nodejs';
const empty=(status:number)=>new NextResponse(null,{status});
// Public endpoint for Endute's signed webhooks. Returns 2xx only after the job is durably stored. No redirects, ever.
export async function POST(request:Request){
 const raw=await request.text();
 const r=await handleEnduteWebhook({raw,timestamp:request.headers.get('endute-webhook-timestamp'),signature:request.headers.get('endute-webhook-signature')});
 return r.body?NextResponse.json(r.body,{status:r.status}):empty(r.status);
}
export function GET(){return empty(404);}
