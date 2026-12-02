// Local terminal only. Never pass credentials as command arguments or print them.
import {spawnSync} from 'node:child_process';import {dirname,resolve} from 'node:path';import {fileURLToPath} from 'node:url';import {hiddenInput,writePrivateMonzo} from './monzo-setup.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');process.chdir(root);
async function main(){
 if(process.argv.length!==2)throw Error('Run node scripts/configure-monzo.mjs without arguments');
 const confidential=await hiddenInput('Is the Monzo client confidential/server-side? Type yes');if(confidential!=='yes')throw Error('A confidential/server-side Monzo client is required');
 const username=await hiddenInput('Veloquid username for the chosen real-data workspace');if(!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(username))throw Error('Enter an existing Veloquid username');
 // Username has a restricted alphabet; no credential appears in SQL/arguments/output.
 const query="SELECT id FROM app_users WHERE username='"+username+"' AND NOT disabled;";
 const result=spawnSync('docker',['compose','--env-file','.local/compose.env','-f','compose.yml','exec','-T','db','psql','-U','postgres','-d','veloquid','-At','-v','ON_ERROR_STOP=1'],{input:query,encoding:'utf8',stdio:['pipe','pipe','pipe'],shell:false});
 const ownerId=result.stdout?.trim();if(result.error||result.status!==0||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(ownerId||''))throw Error('That active Veloquid workspace was not found');
 const clientId=await hiddenInput('Monzo client ID'),clientSecret=await hiddenInput('Monzo client secret');
 await writePrivateMonzo(root,{clientId,clientSecret,ownerId,redirectUri:'http://127.0.0.1:13032/api/monzo/callback',confidential:true});
 console.log('Private Monzo configuration saved. No bank authorisation has started.');
}
main().catch(error=>{console.error(error?.code==='EEXIST'?'Private configuration already exists; it was not overwritten.':error.message==='That active Veloquid workspace was not found'?error.message:'Private setup did not complete. Check the confidential client, workspace and private folder permissions; existing files were retained.');process.exitCode=1;});
