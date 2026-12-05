import type {PoolClient} from 'pg';
import {HttpError} from '../http';
import {endutePresent,enduteLock,loadWorkspace} from './storage';
/** Account removal / kind change / Monzo matching must refuse an account Endute is feeding. Call under the account locks. */
export async function assertEnduteAccountUnlinked(c:PoolClient,owner:string,accountId:string){
 if(!await endutePresent(c))return;
 await enduteLock(c,owner);
 const ws=(await loadWorkspace(c,owner)).data;
 if(ws.phase==='active'&&ws.mappings.some(m=>m.accountId===accountId))throw new HttpError(409,'This account is fed by Endute. Unlink it from Endute first (Bank connections), then try again. Saved history is kept.');
}
export async function enduteLinkedAccountIds(c:PoolClient,owner:string):Promise<Set<string>>{
 if(!await endutePresent(c))return new Set();
 const ws=(await loadWorkspace(c,owner)).data;return new Set(ws.mappings.map(m=>m.accountId));
}
