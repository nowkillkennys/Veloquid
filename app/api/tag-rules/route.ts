import {z} from 'zod';import {requireUser} from '@/lib/server/auth';import {readAutoTags,autoTagCommand} from '@/lib/server/auto-tags';import {HttpError,json,failure,readWrite} from '@/lib/server/http';
export const runtime='nodejs';
async function owner(request:Request){const user=await requireUser();if(request.headers.get('x-veloquid-owner')!==user.id)throw new HttpError(409,'Sign-in changed. Reload your workspace.');return user.id;}
const fail=(e:unknown)=>failure(e instanceof z.ZodError?new HttpError(400,'Invalid auto-tagging rule'):e);
export async function GET(request:Request){try{const id=await owner(request),url=new URL(request.url);if([...url.searchParams.keys()].some(k=>k!=='merchant')||url.searchParams.getAll('merchant').length>1)throw new HttpError(400,'Invalid rule query');return json(await readAutoTags(id,url.searchParams.get('merchant')??'National Lottery'));}catch(e){return fail(e);}}
export async function POST(request:Request){try{const id=await owner(request);return json(await autoTagCommand(id,request.headers.get('idempotency-key'),await readWrite(request,16384)));}catch(e){return fail(e);}}
