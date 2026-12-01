// Restore rehearsal only within a generated disposable verification project.
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {pipeline} from 'node:stream/promises';
import {encryptBackup,decryptBackup} from './backup-format.mjs';
const state=JSON.parse(await readFile('.local/verification/state.json','utf8'));
if(!/^veloquid-check-[a-f0-9]{8}$/.test(state.project)||state.config!=='.local/verification/compose.env'||state.compose!=='compose.verification.yml')throw new Error('Disposable restore scope required');
const compose=['compose','-p',state.project,'--env-file',state.config,'-f',state.compose];
function run(args){const r=spawnSync('docker',[...compose,...args],{stdio:['ignore','pipe','pipe']});if(r.error||r.status!==0)throw new Error('Disposable restore command failed');return r.stdout.toString().trim();}
function completed(child){return new Promise((resolve,reject)=>{child.once('error',()=>reject(new Error('Disposable restore process failed')));child.once('close',code=>code===0?resolve():reject(new Error('Disposable restore process failed')));});}
const folder=await mkdtemp('.local/verification/recovery-'),key=randomBytes(32),encrypted=folder+'/dump.aesgcm',plain=folder+'/dump.restored';
let dump,restore;
const database='veloquid_restore_check_'+randomBytes(4).toString('hex');
try{
 const before=run(['exec','-T','db','psql','-U','postgres','-d','veloquid','-Atc',"SELECT (SELECT count(*) FROM app_users)||':'||(SELECT count(*) FROM accounts)||':'||(SELECT count(*) FROM ledger_sets)"]);
 dump=spawn('docker',[...compose,'exec','-T','db','pg_dump','-U','postgres','-d','veloquid','-Fc'],{stdio:['ignore','pipe','pipe']});dump.stderr.resume();
 await Promise.all([encryptBackup(dump.stdout,encrypted,key),completed(dump)]);
 await decryptBackup(encrypted,plain,key);
 run(['exec','-T','db','createdb','-U','postgres',database]);
 restore=spawn('docker',[...compose,'exec','-T','db','pg_restore','-U','postgres','--exit-on-error','--no-owner','-d',database],{stdio:['pipe','ignore','pipe']});restore.stderr.resume();
 await Promise.all([pipeline(createReadStream(plain),restore.stdin),completed(restore)]);
 const after=run(['exec','-T','db','psql','-U','postgres','-d',database,'-Atc',"SELECT (SELECT count(*) FROM app_users)||':'||(SELECT count(*) FROM accounts)||':'||(SELECT count(*) FROM ledger_sets)"]);
 if(before!==after)throw new Error('Restored fixture row counts differ');
 const result=run(['run','--rm','--no-deps','-e','VERIFY_RESTORE_DATABASE='+database,'verify','tests/restore-check.mjs']);
 console.log(result);console.log('Encrypted pg_dump/pg_restore rehearsal passed; fixture row counts matched.');
}finally{
 dump?.kill('SIGKILL');restore?.kill('SIGKILL');key.fill(0);await rm(folder,{recursive:true,force:true});
}
