import type {PoolClient} from 'pg';
import {open,seal} from '../encryption';
import {HttpError,uuid} from '../http';
import {attemptSchema,connectionSchema,type Kind,type State,type ConnectionView} from './types';
const context=(owner:string,id:string,kind:Kind,version:number)=>`veloquid:monzo:v1:${kind}:${owner}:${id}:${version}`;
async function ownerContext(c:PoolClient,owner:string){uuid(owner);if((await c.query("SELECT current_setting('app.user_id',true) AS owner")).rows[0]?.owner!==owner)throw new HttpError(409,'Monzo workspace changed');}
export async function monzoSchemaReady(c:PoolClient){return (await c.query("SELECT to_regclass('public.monzo_states') IS NOT NULL AS ready")).rows[0]?.ready===true;}
export async function monzoLock(c:PoolClient,owner:string){await ownerContext(c,owner);await c.query('SELECT pg_advisory_xact_lock(1848112702,hashtext($1))',[owner]);}
function validate<K extends Kind>(kind:K,input:unknown):State<K>{if(kind!=='attempt'&&kind!=='connection')throw new HttpError(400,'Invalid Monzo state');return (kind==='attempt'?attemptSchema:connectionSchema).parse(input) as State<K>;}
export async function loadMonzoState<K extends Kind>(c:PoolClient,owner:string,id:string,kind:K):Promise<{version:number;data:State<K>}|null>{
 await ownerContext(c,owner);uuid(id);const row=(await c.query('SELECT payload,version FROM monzo_states WHERE user_id=$1 AND id=$2 AND kind=$3',[owner,id,kind])).rows[0];if(!row)return null;
 if(!Number.isSafeInteger(row.version)||row.version<1||Buffer.byteLength(JSON.stringify(row.payload))>3000000)throw new HttpError(409,'Invalid Monzo state');
 return {version:row.version,data:validate(kind,open(row.payload,context(owner,id,kind,row.version)))};
}
export async function saveMonzoState<K extends Kind>(c:PoolClient,owner:string,id:string,kind:K,version:number,input:State<K>){
 await monzoLock(c,owner);uuid(id);if(!Number.isSafeInteger(version)||version<0||version>=2147483647)throw new HttpError(409,'Invalid Monzo version');
 const data=validate(kind,input),next=version+1;
 if(version===0){const rows=await listMonzoStates(c,owner,kind);if(rows.length>=(kind==='attempt'?100:10))throw new HttpError(409,'Monzo connection capacity reached');if(kind==='attempt'&&(data as State<'attempt'>).phase==='pending'&&rows.some(r=>(r.data as State<'attempt'>).phase==='pending'&&Date.parse((r.data as State<'attempt'>).expiresAt)>Date.now()))throw new HttpError(409,'Finish the pending Monzo authorisation first');}
 const payload=JSON.stringify(seal(data,context(owner,id,kind,next)));if(Buffer.byteLength(payload)>3000000)throw new HttpError(413,'Monzo data capacity reached. Choose a smaller range.');
 const result=version===0?await c.query('INSERT INTO monzo_states(user_id,id,kind,payload,version) VALUES($1,$2,$3,$4,1) ON CONFLICT DO NOTHING',[owner,id,kind,payload]):await c.query('UPDATE monzo_states SET payload=$4,version=$5 WHERE user_id=$1 AND id=$2 AND kind=$3 AND version=$6',[owner,id,kind,payload,next,version]);
 if(result.rowCount!==1)throw new HttpError(409,'Monzo connection changed. Reload.');return next;
}
export async function listMonzoStates<K extends Kind>(c:PoolClient,owner:string,kind:K){await ownerContext(c,owner);const rows=(await c.query('SELECT id FROM monzo_states WHERE user_id=$1 AND kind=$2 ORDER BY id',[owner,kind])).rows;if(rows.length>(kind==='attempt'?100:10))throw new HttpError(409,'Invalid Monzo state capacity');const result=[];for(const row of rows){const state=await loadMonzoState(c,owner,row.id,kind);if(state)result.push({id:String(row.id),...state});}return result;}
export function connectionView(id:string,version:number,data:State<'connection'>):ConnectionView{return {id,version,generation:data.generation,phase:data.phase,updatedAt:data.updatedAt,mappedAccounts:data.mappings.length,accountIds:data.mappings.map(m=>m.accountId),...(data.sync?{sync:data.sync}:{})};}
export async function listMonzoConnections(c:PoolClient,owner:string){if(!await monzoSchemaReady(c))return [];return (await listMonzoStates(c,owner,'connection')).map(r=>connectionView(r.id,r.version,r.data));}
