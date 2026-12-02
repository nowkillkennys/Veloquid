// Explicit operator action: exclude previously imported, exactly matched Monzo
// pot movements from spending/income reports. Without --confirmed it only
// prints the eligible count. Run `node scripts/backup.mjs` first. Outputs
// counts only; no bank call, balance, tag or amount change.
import {spawnSync} from 'node:child_process';import {dirname,resolve} from 'node:path';import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');process.chdir(root);
const extra=process.argv.slice(2);if(extra.length>1||(extra.length===1&&extra[0]!=='--confirmed'))throw Error('Usage: node scripts/exclude-existing-pot-movements.mjs [--confirmed]');
const confirmed=extra[0]==='--confirmed';
const program=`
import {loadTs} from './tests/helpers/load-ts.mjs';
const db=loadTs('lib/server/db.ts'),api=loadTs('lib/server/pot-report-exclusion.ts',{'lib/server/db.ts':db});
try{
 const users=(await db.authDb().query('SELECT id FROM app_users WHERE NOT disabled ORDER BY id LIMIT 2')).rows;
 if(users.length!==1)throw Error('workspace');
 const owner=users[0].id,preview=await api.previewPotReportExclusion(owner);
 if(!${confirmed})console.log(JSON.stringify({preview:true,eligibleCount:preview.eligibleCount}));
 else console.log(JSON.stringify({excludedCount:(await api.applyPotReportExclusion(owner,preview.ledgerVersion)).excludedCount}));
}catch{console.error('Pot movements could not be updated automatically. Edit them individually in the app.');process.exitCode=1;}
finally{await Promise.all([db.authDb().end(),db.financeDb().end()]);}
`;
const args=['compose','--env-file','.local/compose.env','-f','compose.yml','run','--rm','--no-deps','-T','--entrypoint','node','--workdir','/app','-v',resolve(root,'lib')+':/app/lib:ro','-v',resolve(root,'tests/helpers')+':/app/tests/helpers:ro','app','--input-type=module'];
const result=spawnSync('docker',args,{input:program,stdio:['pipe','inherit','inherit'],shell:false});if(result.error||result.status!==0)throw Error('Pot movement action did not complete');
