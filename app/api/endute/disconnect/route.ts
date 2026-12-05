import {enduteWrite,enduteFailure} from '@/lib/server/endute/http';
import {disconnectEndute} from '@/lib/server/endute/sync';
import {json} from '@/lib/server/http';
export const runtime='nodejs';
// Stops local reads and imports; saved history stays. The key is revoked in Endute's portal.
export async function POST(request:Request){try{const {owner}=await enduteWrite(request);return json(await disconnectEndute(owner));}catch(e){return enduteFailure(e);}}
