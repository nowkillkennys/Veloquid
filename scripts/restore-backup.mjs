// Restores an encrypted Veloquid backup (scripts/backup.mjs) into an EMPTY
// database of this deployment, e.g. when moving the demo to another host.
// Guards: requires --confirmed-empty-target, refuses if the target database
// already has any tables, decrypts to a private temporary file that is always
// deleted, and prints counts only (no financial data).
// Usage: node scripts/restore-backup.mjs .local/backups/<file>.pg.aesgcm --confirmed-empty-target
import {readFile,mkdtemp,rm,chmod} from 'node:fs/promises';
import {createReadStream,existsSync} from 'node:fs';
import {spawn,spawnSync} from 'node:child_process';
import {pipeline} from 'node:stream/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {decryptBackup} from './backup-format.mjs';
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)),'..'));
const [source,flag]=process.argv.slice(2);
if(!source||flag!=='--confirmed-empty-target'||process.argv.length!==4)throw new Error('Usage: node scripts/restore-backup.mjs <backup.pg.aesgcm> --confirmed-empty-target');
if(!/^\.local\/backups\/veloquid-[0-9TZ-]+\.pg\.aesgcm$/.test(source)||!existsSync(source))throw new Error('Choose an encrypted backup in .local/backups');
const host=existsSync('.local/compose.host.yml')?['-f','.local/compose.host.yml']:[];
const compose=['compose','--env-file','.local/compose.env','-f','compose.yml',...host];
function sql(query){const r=spawnSync('docker',[...compose,'exec','-T','db','psql','-U','postgres','-d','veloquid','-Atc',query],{encoding:'utf8'});if(r.error||r.status!==0)throw new Error('Database check failed');return r.stdout.trim();}
const done=child=>new Promise((ok,fail)=>{child.once('error',()=>fail(new Error('Restore process failed')));child.once('close',code=>code===0?ok():fail(new Error('pg_restore failed')));});
if(sql("SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')")!=='0')throw new Error('Target database is not empty; refusing to restore');
const key=await readFile('.local/backup.key');if(key.length!==32)throw new Error('Backup key is invalid');
const folder=await mkdtemp('.local/restore-');await chmod(folder,0o700);const plain=folder+'/dump.restored';
try{
 await decryptBackup(source,plain,key);
 const restore=spawn('docker',[...compose,'exec','-T','db','pg_restore','-U','postgres','--exit-on-error','-d','veloquid'],{stdio:['pipe','ignore','pipe']});restore.stderr.resume();
 await Promise.all([pipeline(createReadStream(plain),restore.stdin),done(restore)]);
 console.log('Restored. Counts — users:accounts:ledgers:tables = '+sql("SELECT (SELECT count(*) FROM app_users)||':'||(SELECT count(*) FROM accounts)||':'||(SELECT count(*) FROM ledger_sets)||':'||(SELECT count(*) FROM pg_tables WHERE schemaname='public')"));
}finally{key.fill(0);await rm(folder,{recursive:true,force:true});}
