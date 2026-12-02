import {z} from 'zod';
import {readWrite,json,HttpError} from '@/lib/server/http';
import {insightUser,insightFailure} from '@/lib/server/insights/request';
import {readInsightSnapshot} from '@/lib/server/insights/snapshot';
import {calculateScenarios,confirmTerm} from '@/lib/server/insights/scenarios';
import {month,termSchema} from '@/lib/insights/contracts';
import {buildOptions,minimisedPayload} from '@/lib/server/insights/gemini';
export const runtime='nodejs';
export async function GET(request:Request){try{
 const user=await insightUser(request),url=new URL(request.url);
 if([...url.searchParams.keys()].some(k=>k!=='period')||url.searchParams.getAll('period').length>1)throw new HttpError(400,'Invalid query');
 const snapshot=await readInsightSnapshot(user.id,url.searchParams.get('period')??new Date().toISOString().slice(0,7));
 return json({...snapshot,preview:minimisedPayload(snapshot,buildOptions(snapshot,null))});
}catch(error){return insightFailure(error);}}
export async function POST(request:Request){try{
 const user=await insightUser(request),body=await readWrite(request,16384);
 const period=month.parse(body.period),snapshot=await readInsightSnapshot(user.id,period);
 if(body.action==='confirm'){
  const data=z.object({action:z.literal('confirm'),period:month,snapshotId:z.string(),term:termSchema}).strict().parse(body);
  if(data.snapshotId!==snapshot.snapshotId)throw new HttpError(409,'Saved records changed. Refresh insights.');
  return json(confirmTerm(user.id,user.session,snapshot,data.term));
 }
 try{const calculation=calculateScenarios(user.id,user.session,snapshot,body);return json({snapshotId:snapshot.snapshotId,...calculation,preview:minimisedPayload(snapshot,buildOptions(snapshot,calculation))});}
 catch(error){if(error instanceof HttpError||error instanceof z.ZodError)throw error;throw new HttpError(400,'Check payment budgets, supported dates and scenario limits.');}
}catch(error){return insightFailure(error);}}
