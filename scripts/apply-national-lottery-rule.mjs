// Explicit operator action for the user's confirmed National Lottery → Gambling
// request. Changes uncategorised tags only; no bank call or balance mutation.
import {spawnSync} from 'node:child_process';import {dirname,resolve} from 'node:path';import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');process.chdir(root);
if(process.argv.length!==3||process.argv[2]!=='--confirmed')throw Error('Requires an explicitly confirmed National Lottery → Gambling request');
const program=`
import {randomUUID} from 'node:crypto';
import {loadTs} from './tests/helpers/load-ts.mjs';
const {normaliseMerchant}=loadTs('lib/domain/auto-tags.ts');
const db=loadTs('lib/server/db.ts'),api=loadTs('lib/server/auto-tags.ts',{'lib/server/db.ts':db});
try{
 const users=(await db.authDb().query('SELECT id FROM app_users WHERE NOT disabled ORDER BY id LIMIT 2')).rows;
 if(users.length!==1)throw Error('Choose the workspace through the app instead');
 const owner=users[0].id,snapshot=await api.readAutoTags(owner),existing=snapshot.rules.find(r=>normaliseMerchant(r.merchant)==='national lottery');
 const result=await api.autoTagCommand(owner,randomUUID(),{action:'save',version:snapshot.version,ledgerVersion:snapshot.ledgerVersion,id:existing?.id??null,merchant:'National Lottery',tagName:'Gambling',enabled:true,applyExisting:true});
 console.log(JSON.stringify({ruleActive:true,taggedCount:result.taggedCount}));
}catch{console.error('Rule could not be applied automatically. Use Automatic tagging in the app.');process.exitCode=1;}
finally{await Promise.all([db.authDb().end(),db.financeDb().end()]);}
`;
const args=['compose','--env-file','.local/compose.env','-f','compose.yml','run','--rm','--no-deps','-T','--entrypoint','node','--workdir','/app','-v',resolve(root,'lib')+':/app/lib:ro','-v',resolve(root,'tests/helpers')+':/app/tests/helpers:ro','app','--input-type=module'];
const result=spawnSync('docker',args,{input:program,stdio:['pipe','inherit','inherit'],shell:false});if(result.error||result.status!==0)throw Error('Confirmed rule action did not complete');
