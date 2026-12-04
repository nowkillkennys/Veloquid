import {enduteWrite,enduteFailure} from '@/lib/server/endute/http';
import {discoverEndute} from '@/lib/server/endute/sync';
import {json} from '@/lib/server/http';
export const runtime='nodejs';
export async function POST(request:Request){try{const {owner}=await enduteWrite(request);return json(await discoverEndute(owner));}catch(e){return enduteFailure(e);}}
