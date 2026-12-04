import {json,failure} from '@/lib/server/http';
import {insightUser} from '@/lib/server/insights/request';
import {aiStatus} from '@/lib/server/ai/service';
export const runtime='nodejs';
// Settings screen: switch state, daily allowance and request metadata (never prompts or answers).
export async function GET(request:Request){try{return json(await aiStatus((await insightUser(request)).id));}catch(error){return failure(error);}}
