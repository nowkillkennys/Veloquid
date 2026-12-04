import {readWrite,json,failure,HttpError} from '@/lib/server/http';
import {insightUser} from '@/lib/server/insights/request';
import {aiInsights} from '@/lib/server/ai/service';
export const runtime='nodejs';
// GET: the owner's cards for today (generated automatically at most once per UTC day, cached in memory only).
export async function GET(request:Request){try{
 const user=await insightUser(request);
 if(request.headers.get('sec-fetch-site')==='cross-site')throw new HttpError(403,'Untrusted request origin');
 if([...new URL(request.url).searchParams.keys()].length)throw new HttpError(400,'Invalid query');
 return json(await aiInsights(user.id));
}catch(error){return failure(error);}}
// POST {refresh:true}: the one extra generation allowed per day (origin-checked like other writes).
export async function POST(request:Request){try{
 const user=await insightUser(request),body=await readWrite(request,8192);
 if(Object.keys(body).some(k=>k!=='refresh')||body.refresh!==true)throw new HttpError(400,'Invalid request');
 return json(await aiInsights(user.id,{refresh:true}));
}catch(error){return failure(error);}}
