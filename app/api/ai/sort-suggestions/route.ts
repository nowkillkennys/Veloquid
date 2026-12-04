import {readWrite,json,failure} from '@/lib/server/http';
import {insightUser} from '@/lib/server/insights/request';
import {sortSuggestions} from '@/lib/server/ai/sort';
export const runtime='nodejs';
// Automatic AI endpoint: user-initiated, never polled, empty body. Gate is checked first inside sortSuggestions; suggestions only, nothing is written.
export async function POST(request:Request){try{
 const user=await insightUser(request),body=await readWrite(request,8192);
 return json(await sortSuggestions(user.id,body));
}catch(error){return failure(error);}}
