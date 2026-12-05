import {enduteWrite,enduteFailure} from '@/lib/server/endute/http';
import {resolveItem} from '@/lib/server/endute/sync';
import {json} from '@/lib/server/http';
export const runtime='nodejs';
// Dismiss a quarantined row, accept a transfer flag, or unlink an account (history is kept).
export async function POST(request:Request){try{const {owner,body}=await enduteWrite(request);return json(await resolveItem(owner,body));}catch(e){return enduteFailure(e);}}
