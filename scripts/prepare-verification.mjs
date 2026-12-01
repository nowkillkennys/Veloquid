import {randomBytes} from 'node:crypto';
import {mkdir,writeFile,access} from 'node:fs/promises';
const folder='.local/verification';
await mkdir(folder,{recursive:true,mode:0o700});
try {await access(folder+'/state.json');throw new Error('A verification run already exists. Resume or clean that disposable run before creating another.');}
catch(error){if(error.code!=='ENOENT')throw error;}
const admin=randomBytes(24).toString('hex'),auth=randomBytes(24).toString('hex'),finance=randomBytes(24).toString('hex');
const values={VERIFY_ADMIN_PASSWORD:admin,VERIFY_AUTH_PASSWORD:auth,VERIFY_FINANCE_PASSWORD:finance,
 VERIFY_ADMIN_URL:`postgresql://postgres:${admin}@db:5432/veloquid`,VERIFY_AUTH_URL:`postgresql://veloquid_auth:${auth}@db:5432/veloquid`,
 VERIFY_FINANCE_URL:`postgresql://veloquid_finance:${finance}@db:5432/veloquid`,VERIFY_DATA_KEY:randomBytes(32).toString('base64'),VERIFY_COMMAND_KEY:randomBytes(32).toString('hex')};
await writeFile(folder+'/compose.env',Object.entries(values).map(([key,value])=>`${key}=${value}`).join('\n')+'\n',{mode:0o600,flag:'wx'});
const project='veloquid-check-'+randomBytes(4).toString('hex');
await writeFile(folder+'/state.json',JSON.stringify({project,config:folder+'/compose.env',compose:'compose.verification.yml',port:13033},null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('Disposable verification configuration created; credentials were not printed.');
