import {z} from 'zod';
import {month} from '@/lib/insights/contracts';
import {HttpError,json,readWrite} from '@/lib/server/http';
import {insightUser,insightFailure} from '@/lib/server/insights/request';
import {readInsightSnapshot} from '@/lib/server/insights/snapshot';
import {calculateScenarios,scenarioSchema} from '@/lib/server/insights/scenarios';
import {buildOptions,explainOptions,googleGenerate,minimisedPayload} from '@/lib/server/insights/gemini';
import {reserveAiAttempt} from '@/lib/server/insights/usage';
export const runtime='nodejs';
const schema=z.object({period:month,snapshotId:z.string().max(128),consent:z.literal(true),scenario:scenarioSchema.nullable()}).strict();
export async function POST(request:Request){try{
 const user=await insightUser(request),body=schema.parse(await readWrite(request,16384));
 if(process.env.VELOQUID_AI_ENABLED!=='true')throw new HttpError(503,'Gemini is disabled. Local calculations remain available.');
 const snapshot=await readInsightSnapshot(user.id,body.period);
 if(snapshot.snapshotId!==body.snapshotId)throw new HttpError(409,'Saved records changed. Refresh and review the Google data summary again.');
 const calculation=body.scenario?calculateScenarios(user.id,user.session,snapshot,body.scenario):null;
 const options=buildOptions(snapshot,calculation);
 if(!options.length)return json({provider:'Google Gemini',recommendations:[],message:'There are no supported suggestions for this snapshot; no request was sent.'});
 if(Buffer.byteLength(JSON.stringify(minimisedPayload(snapshot,options)))>8000)throw new HttpError(413,'Summary exceeds the AI request size limit.');
 const release=await reserveAiAttempt(user.id);
 try{return json(await explainOptions({enabled:true,consent:body.consent,snapshot,options,signal:request.signal},googleGenerate));}
 catch{throw new HttpError(502,'Gemini could not provide checked suggestions. Local calculations remain available; no automatic retry was made.');}
 finally{await release().catch(()=>{});}
}catch(error){return insightFailure(error);}}
