// Explicit local operation. enable: backup, apply migration 018 if missing, then redeploy with the Endute override
// (scripts/monzo-deployment.mjs picks it up from .local/endute-enabled.json and preserves AI/Monzo/push overrides).
import {lstat,readFile} from 'node:fs/promises';import {spawnSync} from 'node:child_process';import {dirname,resolve} from 'node:path';import {fileURLToPath} from 'node:url';
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)),'..'));
if(process.argv[2]!=='enable'||process.argv.length!==3)throw Error('Usage: node scripts/endute-deployment.mjs enable');
for(const f of ['.local/endute.key','.local/endute-enabled.json']){const s=await lstat(f);if(!s.isFile()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077))throw Error('Run node scripts/endute-setup.mjs first');}
const run=(cmd,args,input,capture)=>{const r=spawnSync(cmd,args,{input,shell:false,encoding:'utf8',stdio:capture?['pipe','pipe','pipe']:input?['pipe','inherit','inherit']:'inherit'});if(r.error||r.status!==0)throw Error('Endute deployment step failed; activation was not reported successful.');return r.stdout?.trim();};
const base=['compose','--env-file','.local/compose.env','-f','compose.yml'];
run(process.execPath,['scripts/backup.mjs']);
const ready=run('docker',[...base,'exec','-T','db','psql','-U','postgres','-d','veloquid','-At','-v','ON_ERROR_STOP=1'],"SELECT to_regclass('public.endute_states') IS NOT NULL;",true);
if(ready==='f')run('docker',[...base,'exec','-T','db','psql','-U','postgres','-d','veloquid','-v','ON_ERROR_STOP=1'],await readFile('migrations/018-endute-direct.sql','utf8'));else if(ready!=='t')throw Error('Endute schema readiness could not be checked');
run(process.execPath,['scripts/monzo-deployment.mjs','deploy']);
console.log('Endute is deployed. Linking banks happens in Endute; importing needs your explicit review in the app.');
