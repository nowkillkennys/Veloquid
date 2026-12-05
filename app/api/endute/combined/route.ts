import {enduteWrite,enduteFailure} from '@/lib/server/endute/http';
import {stageCombined} from '@/lib/server/endute/sync';
import {json} from '@/lib/server/http';
export const runtime='nodejs';
export async function POST(request:Request){try{const {owner,session,body}=await enduteWrite(request);return json(await stageCombined(owner,session,body));}catch(e){return enduteFailure(e);}}
