import {enduteWrite,enduteFailure} from '@/lib/server/endute/http';
import {reviewView} from '@/lib/server/endute/sync';
import {json} from '@/lib/server/http';
export const runtime='nodejs';
export async function POST(request:Request){try{const {owner,session}=await enduteWrite(request);return json(await reviewView(owner,session));}catch(e){return enduteFailure(e);}}
