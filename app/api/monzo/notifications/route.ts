import {z} from 'zod';import {monzoWrite,monzoFailure} from '@/lib/server/monzo/http';import {registerMonzoWebhooks} from '@/lib/server/monzo/webhook';import {json} from '@/lib/server/http';
// Signed-in, owner-checked. Deliberately outside /api/monzo/webhook/*, which bypasses Cloudflare Access.
export const runtime='nodejs';export async function POST(request:Request){try{const {owner,body}=await monzoWrite(request);const input=z.object({id:z.string().uuid()}).strict().parse(body);return json(await registerMonzoWebhooks(owner,input.id));}catch(e){return monzoFailure(e);}}
