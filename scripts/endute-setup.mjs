// Explicit local operation (your own terminal, on the server). Prepares private Endute configuration.
// The API key (edk_...) is never printed, echoed, passed as an argument or written anywhere except .local/endute.key
// (mode 0600). If you already placed the key file yourself, it is validated and accepted; otherwise you are asked for it
// with hidden input. Usage: node scripts/endute-setup.mjs [--check]
import {constants} from 'node:fs';
import {mkdir,lstat,open} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {hiddenInput} from './monzo-setup.mjs';
export const KEY_FORMAT=/^edk_[A-Za-z0-9_-]{8}_[A-Za-z0-9_-]{43}$/;
export const WEBHOOK_FORMAT=/^whsec_[A-Za-z0-9_+/=-]{16,200}$/;
const OWNER=/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export const KEY_FILE='endute.key',WEBHOOK_FILE='endute-webhook.key',MARKER='endute-enabled.json';
async function folderOf(root){
 const folder=join(root,'.local');await mkdir(folder,{mode:0o700,recursive:true});const s=await lstat(folder);
 if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077))throw Error('Private .local folder must be owned by you with mode 0700');
 return folder;
}
const exists=async p=>{try{await lstat(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}};
/** Reads a private file you placed yourself: regular file, no symlink, yours, mode 0600 (no group/other bits), trimmed. */
export async function readPrivate(path,pattern,max=300){
 let file;try{file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);}catch(e){throw Error(e.code==='ELOOP'?path.split('/').pop()+' must not be a symbolic link':'Cannot open '+path.split('/').pop());}
 try{
  const s=await file.stat();
  if(!s.isFile()||s.nlink!==1)throw Error(path.split('/').pop()+' must be a regular file');
  if(s.uid!==process.getuid())throw Error(path.split('/').pop()+' must be owned by you');
  if(s.mode&0o077)throw Error(path.split('/').pop()+' is readable by others. Run: chmod 600 .local/'+path.split('/').pop());
  if(s.size<8||s.size>max)throw Error(path.split('/').pop()+' has an unexpected size');
  const value=(await file.readFile('utf8')).trim();
  if(!pattern.test(value))throw Error(path.split('/').pop()+' does not look like a valid value of the expected format');
  return value;
 }finally{await file.close();}
}
async function writeNew(path,text){const f=await open(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);try{await f.writeFile(text);await f.sync();}finally{await f.close();}}
async function getJson(fetchImpl,key,path){
 const r=await fetchImpl('https://api.endute.com/v1'+path,{method:'GET',headers:{Accept:'application/json',Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('Endute answered with HTTP '+r.status);
 const body=await r.json();return Array.isArray(body)?body:Array.isArray(body?.results)?body.results:[];
}
/** Counts only: no ids, balances or account numbers. */
export async function checkSummary(key,fetchImpl=fetch){
 const connections=await getJson(fetchImpl,key,'/connections'),accounts=await getJson(fetchImpl,key,'/accounts');
 const types={};for(const a of accounts)types[String(a.account_type)]=(types[String(a.account_type)]??0)+1;
 const clean=v=>String(v??'').replace(/[^\w .&'-]/g,'').slice(0,60);
 return {connections:connections.map(c=>({institution:clean(c.institution),status:clean(c.status),sandbox:c.sandbox===true})),accountsTotal:accounts.length,accountsByType:types};
}
export function formatSummary(s){
 const lines=[`Connections: ${s.connections.length}`,...s.connections.map(c=>`  ${c.institution} · ${c.status} · sandbox: ${c.sandbox?'yes':'no'}`),`Accounts: ${s.accountsTotal}`,...Object.entries(s.accountsByType).sort().map(([t,n])=>`  ${t}: ${n}`)];
 return lines.join('\n');
}
function resolveOwnerViaDocker(username){
 if(!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(username))throw Error('Enter an existing Veloquid username');
 const result=spawnSync('docker',['compose','--env-file','.local/compose.env','-f','compose.yml','exec','-T','db','psql','-U','postgres','-d','veloquid','-At','-v','ON_ERROR_STOP=1'],{input:"SELECT id FROM app_users WHERE username='"+username+"' AND NOT disabled;",encoding:'utf8',stdio:['pipe','pipe','pipe'],shell:false});
 const id=result.stdout?.trim();if(result.error||result.status!==0||!OWNER.test(id||''))throw Error('That active Veloquid workspace was not found');return id;
}
export async function runSetup({root,argv=[],prompt=hiddenInput,fetchImpl=fetch,resolveOwner=resolveOwnerViaDocker,log=console.log}={}){
 const check=argv.includes('--check');if(argv.some(a=>a!=='--check'))throw Error('Usage: node scripts/endute-setup.mjs [--check]');
 const folder=await folderOf(root),keyPath=join(folder,KEY_FILE),webhookPath=join(folder,WEBHOOK_FILE),markerPath=join(folder,MARKER);
 let key;
 if(await exists(keyPath))key=await readPrivate(keyPath,KEY_FORMAT,200);
 else{
  if(check)throw Error('No .local/endute.key yet. Run setup without --check first.');
  key=(await prompt('Endute API key (edk_...)')).trim();if(!KEY_FORMAT.test(key))throw Error('That does not look like an Endute API key (edk_...). Nothing was saved.');
  await writeNew(keyPath,key+'\n');
 }
 if(check){log(formatSummary(await checkSummary(key,fetchImpl)));return;}
 let webhook=false;
 if(await exists(webhookPath)){await readPrivate(webhookPath,WEBHOOK_FORMAT,300);webhook=true;}
 else{const secret=(await prompt('Endute webhook signing secret (whsec_..., press Enter to skip)')).trim();if(secret){if(!WEBHOOK_FORMAT.test(secret))throw Error('That does not look like a webhook secret (whsec_...). Nothing else was saved.');await writeNew(webhookPath,secret+'\n');webhook=true;}}
 if(await exists(markerPath)){
  // The webhook secret may have been placed after the first setup: keep the marker's flag in step with the file.
  const marker=JSON.parse(await readPrivate(markerPath,/^\{[\s\S]*\}$/,2000));
  if(Boolean(marker.webhook)!==webhook){marker.webhook=webhook;marker.updatedAt=new Date().toISOString();const f=await open(markerPath,constants.O_WRONLY|constants.O_TRUNC|constants.O_NOFOLLOW);try{await f.writeFile(JSON.stringify(marker)+'\n');await f.sync();}finally{await f.close();}log('Webhook setting updated. Run node scripts/endute-deployment.mjs enable to apply it.');}
 }else{
  const owner=resolveOwner((await prompt('Veloquid username for the workspace Endute belongs to')).trim());
  await writeNew(markerPath,JSON.stringify({enabled:true,ownerId:owner,webhook,updatedAt:new Date().toISOString()})+'\n');
 }
 log('Private Endute configuration is in place (key not shown).');
 try{const connections=await getJson(fetchImpl,key,'/connections');log(`Test call succeeded: ${connections.length} connection(s). Next: node scripts/endute-deployment.mjs enable`);}
 catch(e){log('Saved, but the test call failed ('+String(e.message).replace(/edk_\S+/g,'[key]')+'). Check the key in Endute, then run with --check.');}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');process.chdir(root);
 runSetup({root,argv:process.argv.slice(2)}).catch(e=>{console.error(String(e?.message||'Endute setup did not complete').replace(/edk_\S+/g,'[key]'));process.exitCode=1;});
}
