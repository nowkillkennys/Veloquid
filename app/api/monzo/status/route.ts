import {monzoUser,monzoFailure} from '@/lib/server/monzo/http';
import {monzoConfiguration} from '@/lib/server/monzo/configuration';
import {forOwner} from '@/lib/server/db';
import {monzoSchemaReady,listMonzoConnections} from '@/lib/server/monzo/storage';
import {json} from '@/lib/server/http';
export const runtime='nodejs';
export async function GET(request:Request){try{const {owner}=await monzoUser(request);let configured=false;try{configured=(await monzoConfiguration()).ownerId===owner;}catch{}return json(await forOwner(owner,async c=>({configured,ready:configured&&await monzoSchemaReady(c),connections:await listMonzoConnections(c,owner)})));}catch(e){return monzoFailure(e);}}
