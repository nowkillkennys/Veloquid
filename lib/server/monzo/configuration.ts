import 'server-only';
import {open as openFile,lstat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {z} from 'zod';
import {appOrigin,HttpError} from '../http';
import {opaque,type MonzoCredentials} from './types';
export interface PrivateMonzoConfig extends MonzoCredentials {ownerId:string;}
const schema=z.object({clientId:opaque,clientSecret:opaque,ownerId:z.string().uuid(),redirectUri:z.string().url(),confidential:z.literal(true)}).strict();
export async function monzoConfiguration():Promise<PrivateMonzoConfig>{
 if(process.env.MONZO_DIRECT_ENABLED!=='true')throw new HttpError(503,'Monzo direct is disabled');
 const path='/run/secrets/monzo-client.json',stat=await lstat(path);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==process.getuid?.()||stat.nlink!==1||(stat.mode&0o077)!==0||stat.size>16384||stat.size<2)throw new HttpError(503,'Monzo private configuration is unavailable');
 const file=await openFile(path,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{const actual=await file.stat();if(actual.ino!==stat.ino||actual.dev!==stat.dev||(actual.mode&0o077)!==0)throw new Error();const c=schema.parse(JSON.parse(await file.readFile('utf8')));if(c.redirectUri!==appOrigin().origin+'/api/monzo/callback')throw new Error();return {ownerId:c.ownerId,clientId:c.clientId,clientSecret:c.clientSecret,redirectUri:c.redirectUri};}catch{throw new HttpError(503,'Monzo private configuration is unavailable');}finally{await file.close();}
}
