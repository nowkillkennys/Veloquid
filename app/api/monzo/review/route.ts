import {monzoWrite,monzoFailure} from '@/lib/server/monzo/http';import {reviewMonzo} from '@/lib/server/monzo/imports';import {json} from '@/lib/server/http';
export const runtime='nodejs';export async function POST(request:Request){try{const {owner,session,body}=await monzoWrite(request);return json(await reviewMonzo(owner,session,body));}catch(e){return monzoFailure(e);}}
