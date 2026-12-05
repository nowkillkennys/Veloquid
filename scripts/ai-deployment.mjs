import {existsSync} from 'node:fs';
// Explicit local operational action; never prints or parses normal private config.
import {lstat,readFile,writeFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
process.chdir(root);
const action=process.argv[2];
if(!['enable','disable'].includes(action)||process.argv.length!==3)throw Error('Usage: node scripts/ai-deployment.mjs enable|disable');
let monzo=false;try{await lstat('.local/monzo-enabled.json');monzo=true;}catch(error){if(error.code!=='ENOENT')throw error;}
let push=false;try{await lstat('.local/push-enabled.json');push=true;}catch(error){if(error.code!=='ENOENT')throw error;}
let endute=false;try{await lstat('.local/endute-enabled.json');endute=true;}catch(error){if(error.code!=='ENOENT')throw error;}
const monzoFiles=[...(monzo?['-f','compose.monzo.yml']:[]),...(push?['-f','compose.push.yml']:[]),...(endute?['-f','compose.endute.yml']:[])];
const environment={...process.env,VELOQUID_MONZO_UID:String(process.getuid()),VELOQUID_MONZO_GID:String(process.getgid()),VELOQUID_AI_UID:String(process.getuid()),VELOQUID_AI_GID:String(process.getgid()),VELOQUID_PUSH_UID:String(process.getuid()),VELOQUID_PUSH_GID:String(process.getgid())};
environment.VELOQUID_ENDUTE_UID=String(process.getuid());environment.VELOQUID_ENDUTE_GID=String(process.getgid());
if(endute){const marker=JSON.parse(await readFile('.local/endute-enabled.json','utf8'));environment.VELOQUID_ENDUTE_OWNER_ID=String(marker.ownerId||'');if(marker.webhook)environment.VELOQUID_ENDUTE_WEBHOOK_FILE=resolve('.local/endute-webhook.key');}
if(push)environment.VELOQUID_VAPID_PUBLIC_KEY=(await readFile('.local/vapid.pub','utf8')).trim();
function run(command,args,input){const result=spawnSync(command,args,{env:environment,stdio:input?['pipe','inherit','inherit']:'inherit',input,shell:false});if(result.error||result.status!==0)throw Error('AI deployment step failed; activation was not reported successful.');}
const compose=['compose','--env-file','.local/compose.env','-f','compose.yml',...(existsSync('.local/compose.host.yml')?['-f','.local/compose.host.yml']:[])];
async function verifyIngress(){
 for(let attempt=0;attempt<5;attempt++){
  try{const r=await fetch('http://127.0.0.1:13032/login',{redirect:'manual',signal:AbortSignal.timeout(5000)});if(r.status===200)return;}catch{}
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
 throw Error('Deployment did not pass the ingress HTTP check. Inspect local service health before using the app.');
}
if(action==='enable'){
 const info=await lstat('.local/gemini.key');
 if(!info.isFile()||info.isSymbolicLink()||info.uid!==process.getuid()||info.nlink!==1||(info.mode&0o077))throw Error('Save a private Gemini key first.');
 run(process.execPath,['scripts/backup.mjs']);
 // This exact migration has no dependency on banking migrations011/012.
 run('docker',[...compose,'exec','-T','db','psql','-U','postgres','-d','veloquid','-v','ON_ERROR_STOP=1'],await readFile('migrations/013-ai-usage.sql','utf8'));
 run('docker',[...compose,'-f','compose.ai.yml',...monzoFiles,'up','-d','--no-build','--no-deps','--force-recreate','--wait','app','ingress']);
 await verifyIngress();
 await writeFile('.local/ai-enabled.json',JSON.stringify({enabled:true,model:'gemini-3.5-flash-lite',updatedAt:new Date().toISOString()})+'\n',{mode:0o600});
 console.log('AI is enabled server-side. Each in-app request still requires explicit summary consent.');
}else{
 run('docker',[...compose,...monzoFiles,'up','-d','--no-build','--no-deps','--force-recreate','--wait','app','ingress']);
 await verifyIngress();
 await rm('.local/ai-enabled.json',{force:true});
 console.log('AI disabled; key retained privately and local scenarios remain available.');
}
