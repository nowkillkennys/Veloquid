import {cookies} from 'next/headers';
import {requireUser,tokenHash} from '../auth';
import {touchesSession} from '../session-policy';
import {cookieName,HttpError,json,failure} from '../http';
import {ZodError} from 'zod';
export async function insightUser(request:Request){
 const user=await requireUser(touchesSession(request));
 if(request.headers.get('x-veloquid-owner')!==user.id)throw new HttpError(409,'Sign-in changed. Reload your workspace.');
 const token=(await cookies()).get(cookieName())?.value;
 if(!token)throw new HttpError(401,'Sign in required');
 return {...user,session:tokenHash(token)};
}
export function insightFailure(error:unknown){return error instanceof ZodError?json({error:'Check the scenario fields, APR confirmation and supported limits.'},400):failure(error);}
