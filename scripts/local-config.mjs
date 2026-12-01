import {randomBytes} from 'node:crypto';
import {mkdirSync,writeFileSync,existsSync,chmodSync} from 'node:fs';
const file='.local/compose.env';mkdirSync('.local',{recursive:true,mode:0o700});chmodSync('.local',0o700);
if(existsSync(file)){console.log('Existing private local configuration retained.');process.exit(0)}
const secret=()=>randomBytes(32).toString('hex');const admin=secret(),auth=secret(),finance=secret();
writeFileSync(file,`DB_ADMIN_PASSWORD=${admin}\nAUTH_PASSWORD=${auth}\nFINANCE_PASSWORD=${finance}\nAUTH_DATABASE_URL=postgresql://veloquid_auth:${auth}@db:5432/veloquid\nFINANCE_DATABASE_URL=postgresql://veloquid_finance:${finance}@db:5432/veloquid\nDATA_KEY=${randomBytes(32).toString('base64')}\nCOMMAND_KEY=${secret()}\n`,{mode:0o600,flag:'wx'});
console.log('Private local configuration created; values were not printed.');
