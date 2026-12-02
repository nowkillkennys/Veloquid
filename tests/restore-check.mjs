import assert from 'node:assert/strict';
import pg from 'pg';
import {createHash} from 'node:crypto';
import {loadTs} from './helpers/load-ts.mjs';
if(process.env.VERIFY_ORIGIN!=='http://127.0.0.1:13033')throw new Error('Disposable restore environment required');
const target=process.env.VERIFY_RESTORE_DATABASE;
if(!/^veloquid_restore_check_[a-f0-9]{8}$/.test(target||''))throw new Error('Disposable restore target required');
const adminUrl=new URL(process.env.VERIFY_ADMIN_URL);adminUrl.pathname='/'+target;
const financeUrl=new URL(process.env.VERIFY_FINANCE_URL);financeUrl.pathname='/'+target;
process.env.VELOQUID_FINANCE_DATABASE_URL=financeUrl.href;
const source=new pg.Pool({connectionString:process.env.VERIFY_ADMIN_URL}),admin=new pg.Pool({connectionString:adminUrl.href}),db=loadTs('lib/server/db.ts'),accounts=loadTs('lib/server/accounts.ts',{'./db':db}),crypto=loadTs('lib/server/encryption.ts');
try{
 const owner=(await admin.query('SELECT user_id FROM accounts ORDER BY id LIMIT 1')).rows[0]?.user_id;assert.ok(owner,'Fixture accounts must exist before dump');
 const restored=await accounts.readAccounts(owner);assert.ok(restored.length>0);for(const row of restored)assert.match(row.signedMinor,/^-?\d+$/);
 const policy=(await admin.query("SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='public.accounts'::regclass")).rows[0];assert.equal(policy.relrowsecurity,true);assert.equal(policy.relforcerowsecurity,true);
 const collections={profiles:'profile',tag_sets:'tags',budget_sets:'budgets',planner_sets:'planner',ledger_sets:'ledger',preference_sets:'preferences',statement_sets:'statements'};
 const descriptors=[['accounts',r=>`veloquid:accounts:v1:${r.user_id}:${r.id}:${r.kind}:${r.version}`],
  ...Object.entries(collections).map(([table,purpose])=>[table,r=>`veloquid:${purpose}:v1:${r.user_id}:${r.version}`]),
  ['bank_connections',r=>`veloquid:bank-connection:v1:${r.user_id}:${r.id}:${r.version}`],
  ['bank_authorisation_attempts',r=>`veloquid:bank-attempt:v1:${r.user_id}:${r.id}:${r.version}`],
  ['monzo_states',r=>`veloquid:monzo:v1:${r.kind}:${r.user_id}:${r.id}:${r.version}`],
  ['bank_runtime',r=>`veloquid:bank-runtime:v1:${r.user_id}:${r.id}:${r.kind}:${r.version}`]];
 let compared=0;
 for(const [table,context]of descriptors){
  const capture=async pool=>(await pool.query(`SELECT * FROM ${table}`)).rows.map(row=>{
   let outcome;try{outcome=createHash('sha256').update(JSON.stringify(crypto.open(row.payload,context(row)))).digest('hex');}
   catch{outcome='AUTHENTICATION_FAILED';} // Deliberately corrupted negative fixtures must fail identically after restore.
   return {resource:context(row),outcome};
  }).sort((a,b)=>a.resource.localeCompare(b.resource));
  const original=await capture(source),restored=await capture(admin);assert.deepEqual(restored,original,`Restored encrypted recovery outcomes differ for ${table}`);compared+=original.length;
  const rls=(await admin.query('SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid=$1::regclass',['public.'+table])).rows[0];assert.equal(rls.relrowsecurity,true);assert.equal(rls.relforcerowsecurity,true);
 }
 assert.ok(compared>0);
 console.log('Restored encrypted-row recovery outcomes matched the source with the separate data key; forced RLS retained across all checked tables.');
}finally{await Promise.all([source.end(),admin.end(),db.financeDb().end()]);}
