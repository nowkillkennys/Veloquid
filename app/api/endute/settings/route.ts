import {enduteWrite,enduteFailure} from '@/lib/server/endute/http';
import {updateSettings} from '@/lib/server/endute/sync';
import {json} from '@/lib/server/http';
export const runtime='nodejs';
export async function POST(request:Request){try{const {owner,body}=await enduteWrite(request);return json(await updateSettings(owner,body));}catch(e){return enduteFailure(e);}}
