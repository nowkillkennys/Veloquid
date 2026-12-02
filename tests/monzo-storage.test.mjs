import test,{before,after} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import pg from 'pg';import {loadTs} from './helpers/load-ts.mjs';
const storage=loadTs('lib/server/monzo/storage.ts');
assert.ok(process.env.VERIFY_ADMIN_URL,'Disposable database required');const admin=new pg.Pool({connectionString:process.env.VERIFY_ADMIN_URL});const db=loadTs('lib/server/db.ts');const owners=[randomUUID(),randomUUID()];
const run=(owner,fn)=>db.forOwner(owner,fn);
const attempt=()=>({sessionDigest:'a'.repeat(64),stateDigest:'b'.repeat(64),redirectUri:'http://127.0.0.1:13033/api/monzo/callback',expiresAt:new Date(Date.now()+600000).toISOString(),phase:'cancelled',connectionId:null});
before(async()=>{for(const owner of owners)await admin.query('INSERT INTO app_users(id,username,password_hash) VALUES($1,$2,$3)',[owner,'verify-'+randomUUID(),'unused']);});
after(async()=>{await Promise.all([admin.end(),db.financeDb().end(),db.authDb().end()]);});
test('Monzo encrypted owner state, RLS and optimistic versions',async()=>{
 const id=randomUUID(),data=attempt();assert.equal(await run(owners[0],c=>storage.monzoSchemaReady(c)),true);
 assert.equal(await run(owners[0],c=>storage.saveMonzoState(c,owners[0],id,'attempt',0,data)),1);
 assert.deepEqual((await run(owners[0],c=>storage.loadMonzoState(c,owners[0],id,'attempt'))).data,data);
 assert.equal(await run(owners[1],c=>storage.loadMonzoState(c,owners[1],id,'attempt')),null);
 await assert.rejects(run(owners[1],c=>storage.loadMonzoState(c,owners[0],id,'attempt')));
 const stored=(await admin.query('SELECT payload FROM monzo_states WHERE user_id=$1 AND id=$2',[owners[0],id])).rows[0].payload;
 assert.equal(JSON.stringify(stored).includes(data.stateDigest),false);
 const updates=await Promise.allSettled([1,2].map(()=>run(owners[0],c=>storage.saveMonzoState(c,owners[0],id,'attempt',1,data))));assert.equal(updates.filter(r=>r.status==='fulfilled').length,1);
 await assert.rejects(db.authDb().query('SELECT * FROM monzo_states LIMIT 0'));await assert.rejects(db.financeDb().query('DELETE FROM monzo_states WHERE false'));
});
test('Monzo AAD rejects replay across kind, owner, resource and version',async()=>{
 const id=randomUUID();await run(owners[0],c=>storage.saveMonzoState(c,owners[0],id,'attempt',0,attempt()));
 const payload=(await admin.query('SELECT payload FROM monzo_states WHERE user_id=$1 AND id=$2',[owners[0],id])).rows[0].payload;
 for(const [owner,target,kind,version] of [[owners[1],id,'attempt',1],[owners[0],randomUUID(),'attempt',1],[owners[0],id,'connection',1]]){
 await admin.query('INSERT INTO monzo_states(user_id,id,kind,payload,version) VALUES($1,$2,$3,$4,$5)',[owner,target,kind,payload,version]);await assert.rejects(run(owner,c=>storage.loadMonzoState(c,owner,target,kind)));await admin.query('DELETE FROM monzo_states WHERE user_id=$1 AND id=$2 AND kind=$3',[owner,target,kind]);}
 await admin.query('UPDATE monzo_states SET version=2 WHERE user_id=$1 AND id=$2 AND kind=\'attempt\'',[owners[0],id]);await assert.rejects(run(owners[0],c=>storage.loadMonzoState(c,owners[0],id,'attempt')));await admin.query('DELETE FROM monzo_states WHERE user_id=$1 AND id=$2',[owners[0],id]);
});

test('Monzo connection views hide tokens and leases; generation writes are version fenced',async()=>{
 const id=randomUUID(),data={generation:1,phase:'connected',token:{accessToken:'synthetic-access',refreshToken:'synthetic-refresh',expiresAt:new Date(Date.now()+60000).toISOString(),providerUserId:'user_fixture'},lease:null,choices:[],mappings:[],sources:[],preview:null,updatedAt:new Date().toISOString()};
 await run(owners[0],c=>storage.saveMonzoState(c,owners[0],id,'connection',0,data));
 const next={...data,generation:2,lease:{id:randomUUID(),until:new Date(Date.now()+60000).toISOString(),kind:'refresh'}};
 await run(owners[0],c=>storage.saveMonzoState(c,owners[0],id,'connection',1,next));
 await assert.rejects(run(owners[0],c=>storage.saveMonzoState(c,owners[0],id,'connection',1,data)));
 const views=await run(owners[0],c=>storage.listMonzoConnections(c,owners[0]));assert.equal(JSON.stringify(views).includes('synthetic'),false);assert.equal(views.find(v=>v.id===id).generation,2);
 await assert.rejects(run(owners[0],c=>storage.saveMonzoState(c,owners[0],id,'connection',2,{...next,generation:0})));
});
test('only one unexpired pending authorisation can exist per owner',async()=>{
 await run(owners[0],c=>storage.saveMonzoState(c,owners[0],randomUUID(),'attempt',0,{...attempt(),phase:'pending'}));
 await assert.rejects(run(owners[0],c=>storage.saveMonzoState(c,owners[0],randomUUID(),'attempt',0,{...attempt(),phase:'pending'})));
});
