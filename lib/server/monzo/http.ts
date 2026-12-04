import {z} from 'zod';
import {cookies} from 'next/headers';
import {requireUser} from '../auth';
import {touchesSession} from '../session-policy';
import {HttpError,cookieName,readWrite,failure} from '../http';
import {MonzoError} from './types';
export async function monzoUser(request:Request){const user=await requireUser(touchesSession(request));if(request.headers.get('x-veloquid-owner')!==user.id)throw new HttpError(409,'Sign-in changed. Reload your workspace.');const session=(await cookies()).get(cookieName())?.value;if(!session)throw new HttpError(401,'Sign in required');return {owner:user.id,session};}
export async function monzoWrite(request:Request){const identity=await monzoUser(request);return {...identity,body:await readWrite(request,65536)};}
export function monzoFailure(error:unknown){return failure(error instanceof z.ZodError?new HttpError(400,'Invalid Monzo request'):error instanceof MonzoError?new HttpError(error.code==='PERMISSION_REQUIRED'?403:error.code==='RATE_LIMITED'?429:502,error.code==='PERMISSION_REQUIRED'?'Approve access in the Monzo app, then check again.':error.code==='RATE_LIMITED'?'Monzo request limit reached. Try again later.':'Monzo could not complete this request. Reload or reconnect.'):error);}
