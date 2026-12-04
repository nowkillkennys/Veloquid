// Explicit local operation. Normal private configuration is consumed only by Docker.
import {lstat,readFile,writeFile,rm} from 'node:fs/promises';import {spawnSync} from 'node:child_process';import {dirname,resolve} from 'node:path';import {fileURLToPath} from 'node:url';import {monzoComposeFiles} from './monzo-setup.mjs';
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)),'..'));
const action=process.argv[2];if(!['deploy','enable','disable'].includes(action)||process.argv.length!==3)throw Error('Usage: node scripts/monzo-deployment.mjs deploy|enable|disable');
const exists=async path=>{try{await lstat(path);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}};
const ai=await exists('.local/ai-enabled.json'),push=await exists('.local/push-enabled.json'),wasMonzo=await exists('.local/monzo-enabled.json'),monzo=action==='enable'||(action==='deploy'&&wasMonzo);
const endute=await exists('.local/endute-enabled.json');
const env={...process.env,VELOQUID_ENDUTE_UID:String(process.getuid()),VELOQUID_ENDUTE_GID:String(process.getgid()),VELOQUID_AI_UID:String(process.getuid()),VELOQUID_AI_GID:String(process.getgid()),VELOQUID_MONZO_UID:String(process.getuid()),VELOQUID_MONZO_GID:String(process.getgid()),VELOQUID_PUSH_UID:String(process.getuid()),VELOQUID_PUSH_GID:String(process.getgid())};
// Push (optional, opt-in): the public VAPID key is not secret; the private key is only mounted as a file by compose.push.yml.
if(push)env.VELOQUID_VAPID_PUBLIC_KEY=(await readFile('.local/vapid.pub','utf8')).trim();
// Endute (optional, opt-in): non-secret owner id and webhook-file choice come from the private marker; secrets are only mounted as files by compose.endute.yml.
if(endute){const marker=JSON.parse(await readFile('.local/endute-enabled.json','utf8'));env.VELOQUID_ENDUTE_OWNER_ID=String(marker.ownerId||'');if(marker.webhook)env.VELOQUID_ENDUTE_WEBHOOK_FILE=resolve('.local/endute-webhook.key');}
function run(command,args,input,capture=false){const result=spawnSync(command,args,{env,input,shell:false,encoding:'utf8',stdio:capture?['pipe','pipe','pipe']:input?['pipe','inherit','inherit']:'inherit'});if(result.error||result.status!==0)throw Error('Monzo deployment step failed; activation was not reported successful.');return result.stdout?.trim();}
const base=['compose','--env-file','.local/compose.env','-f','compose.yml'];
if(action==='enable'){
 const stat=await lstat('.local/monzo-client.json');if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==process.getuid()||stat.nlink!==1||(stat.mode&0o077))throw Error('Create private Monzo configuration first');
 run(process.execPath,['scripts/backup.mjs']);
 const ready=run('docker',[...base,'exec','-T','db','psql','-U','postgres','-d','veloquid','-At','-v','ON_ERROR_STOP=1'],"SELECT to_regclass('public.monzo_states') IS NOT NULL;",true);
 if(ready==='f')run('docker',[...base,'exec','-T','db','psql','-U','postgres','-d','veloquid','-v','ON_ERROR_STOP=1'],await readFile('migrations/014-monzo-direct.sql','utf8'));else if(ready!=='t')throw Error('Monzo schema readiness could not be checked');
}
const files=monzoComposeFiles({ai,monzo,push,endute});run('docker',['build','--target','app','-t','veloquid-app','.']);
run('docker',['compose','--env-file','.local/compose.env',...files.flatMap(file=>['-f',file]),'up','-d','--no-build','--no-deps','--force-recreate','--wait','app','ingress']);
let ready=false;for(let i=0;i<5;i++){try{const r=await fetch('http://127.0.0.1:13032/login',{redirect:'manual',signal:AbortSignal.timeout(5000)});if(r.status===200){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,1000));}if(!ready)throw Error('App ingress check failed');
if(monzo)await writeFile('.local/monzo-enabled.json',JSON.stringify({enabled:true,updatedAt:new Date().toISOString()})+'\n',{mode:0o600});else if(action==='disable')await rm('.local/monzo-enabled.json',{force:true});
console.log(monzo?'Monzo connector deployed. Authorisation and import still require your explicit app actions.':'Monzo routes deployed with live access disabled. Existing optional AI and push configuration retained.');
