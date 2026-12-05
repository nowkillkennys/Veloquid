import {enduteWrite,enduteFailure} from '@/lib/server/endute/http';
import {confirmCombined} from '@/lib/server/endute/sync';
import {notifyAfterRefresh} from '@/lib/server/push/events';
import {json,uuid} from '@/lib/server/http';
export const runtime='nodejs';
export async function POST(request:Request){try{const {owner,session,body}=await enduteWrite(request);const result=await confirmCombined(owner,session,uuid(request.headers.get('idempotency-key')),body);void notifyAfterRefresh(owner).catch(()=>{});return json(result);}catch(e){return enduteFailure(e);}}
