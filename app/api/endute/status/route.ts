import {enduteUser,enduteFailure} from '@/lib/server/endute/http';
import {enduteStatus} from '@/lib/server/endute/status';
import {json} from '@/lib/server/http';
export const runtime='nodejs';
// Reads only saved state (no Endute call); background polling (X-Veloquid-Background) never extends the session.
export async function GET(request:Request){try{const {owner}=await enduteUser(request);return json(await enduteStatus(owner));}catch(e){return enduteFailure(e);}}
