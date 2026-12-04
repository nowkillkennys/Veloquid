import {enduteWrite,enduteFailure} from '@/lib/server/endute/http';
import {refreshEndute} from '@/lib/server/endute/sync';
import {notifyAfterRefresh} from '@/lib/server/push/events';
import {json} from '@/lib/server/http';
export const runtime='nodejs';
// "Sync now": re-reads what Endute already holds (Endute has no live refresh). Always an explicit user action.
export async function POST(request:Request){try{const {owner,body}=await enduteWrite(request);if(Object.keys(body).length)return json({error:'Unknown request field'},400);const r=await refreshEndute(owner,{trigger:'manual'});if('updated' in r&&r.imported>0)void notifyAfterRefresh(owner).catch(()=>{});return json(r);}catch(e){return enduteFailure(e);}}
