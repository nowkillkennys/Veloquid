import {z} from 'zod';import {monzoWrite,monzoFailure} from '@/lib/server/monzo/http';import {refreshCombined} from '@/lib/server/monzo/combined';import {json} from '@/lib/server/http';import {notifyAfterRefresh} from '@/lib/server/push/events';
export const runtime='nodejs';
const schema=z.object({id:z.string().uuid(),automatic:z.boolean().default(false),categoriseExisting:z.boolean().default(false)}).strict();
// Only manual refreshes count as activity; automatic background ones (validated body.automatic===true) never touch.
export const refreshTouches=(request:Request,body:Record<string,unknown>)=>!(request.headers.get('x-veloquid-background')==='true'&&schema.parse(body).automatic);
export async function POST(request:Request){try{const {owner,session,body}=await monzoWrite(request,b=>refreshTouches(request,b));const input=schema.parse(body);const result=await refreshCombined(owner,session,input.id,input.automatic,input.categoriseExisting);if((result as {updated?:boolean}).updated)void notifyAfterRefresh(owner).catch(()=>{});return json(result);}catch(e){return monzoFailure(e);}}
