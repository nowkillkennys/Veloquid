import {z} from 'zod';
import {cookies} from 'next/headers';
import {requireUser} from '../auth';
import {touchesSession} from '../session-policy';
import {HttpError,cookieName,readWrite,failure} from '../http';
import {MonzoError} from './types';
export async function monzoUser(request:Request,touch=touchesSession(request)){const user=await requireUser(touch);if(request.headers.get('x-veloquid-owner')!==user.id)throw new HttpError(409,'Sign-in changed. Reload your workspace.');const session=(await cookies()).get(cookieName())?.value;if(!session)throw new HttpError(401,'Sign in required');return {owner:user.id,session};}
// `touchAfterBody` (optional) decides from the validated body whether the request counts as user activity. The session is
// checked without a touch first, so an automatic background refresh can never extend it.
export async function monzoWrite(request:Request,touchAfterBody?:(body:Record<string,unknown>)=>boolean){const identity=await monzoUser(request,touchAfterBody?false:undefined);const body=await readWrite(request,65536);if(touchAfterBody&&touchAfterBody(body))await requireUser(true);return {...identity,body};}
export function monzoFailure(error:unknown){return failure(error instanceof z.ZodError?new HttpError(400,'Invalid Monzo request'):error instanceof MonzoError?new HttpError(error.code==='PERMISSION_REQUIRED'?403:error.code==='RATE_LIMITED'?429:502,error.code==='PERMISSION_REQUIRED'?'Approve access in the Monzo app, then check again.':error.code==='RATE_LIMITED'?'Monzo request limit reached. Try again later.':'Monzo could not complete this request. Reload or reconnect.'):error);}
