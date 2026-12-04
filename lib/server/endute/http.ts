import {z} from 'zod';
import {cookies} from 'next/headers';
import {requireUser} from '../auth';
import {touchesSession} from '../session-policy';
import {HttpError,cookieName,readWrite,failure} from '../http';
import {EnduteError} from './client';
import {failureMessage} from './sync';
export async function enduteUser(request:Request,touch=touchesSession(request)){const user=await requireUser(touch);if(request.headers.get('x-veloquid-owner')!==user.id)throw new HttpError(409,'Sign-in changed. Reload your workspace.');const session=(await cookies()).get(cookieName())?.value;if(!session)throw new HttpError(401,'Sign in required');return {owner:user.id,session};}
export async function enduteWrite(request:Request){const identity=await enduteUser(request);const body=await readWrite(request,65536);return {...identity,body};}
export function enduteFailure(error:unknown){
 if(error instanceof z.ZodError)return failure(new HttpError(400,'Invalid Endute request'));
 if(error instanceof EnduteError)return failure(new HttpError(error.code==='throttled'?429:error.code==='not_configured'?503:error.code==='subscription_lapsed'?402:502,String(failureMessage(error))));
 return failure(error);
}
