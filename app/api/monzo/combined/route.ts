import {monzoWrite,monzoFailure} from '@/lib/server/monzo/http';import {stageCombined} from '@/lib/server/monzo/combined';import {json} from '@/lib/server/http';
export const runtime='nodejs';export async function POST(request:Request){try{const {owner,session,body}=await monzoWrite(request);return json(await stageCombined(owner,session,body));}catch(e){return monzoFailure(e);}}
