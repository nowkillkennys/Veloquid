import {readWrite,json,failure} from '@/lib/server/http';
import {insightUser} from '@/lib/server/insights/request';
import {askAi} from '@/lib/server/ai/service';
export const runtime='nodejs';
// Automatic AI endpoint: user-initiated, never polled. Gate (server connection + automaticAi preference) is checked first inside askAi.
export async function POST(request:Request){try{
 const user=await insightUser(request),body=await readWrite(request,8192);
 return json(await askAi(user.id,body));
}catch(error){return failure(error);}}
