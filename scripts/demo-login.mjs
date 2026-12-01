import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {existsSync,writeFileSync} from 'node:fs';
const file='.local/access.md';
if(existsSync(file)){console.log('Existing private demo login retained.');process.exit(0)}
if(!existsSync('.local/compose.env'))throw new Error('Generate local configuration first');
const username='demo',password=randomBytes(24).toString('base64url');
const result=spawnSync('docker',['compose','--env-file','.local/compose.env','-f','compose.yml','run','--rm','-T','provision'],{input:JSON.stringify({username,password}),encoding:'utf8',maxBuffer:1024*1024});
if(result.status!==0){console.error('Demo provisioning did not complete. Check local database/service setup; credentials were not printed.');process.exit(1)}
writeFileSync(file,`# Veloquid local demo sign-in\n\nURL: http://127.0.0.1:13032/login\n\nUsername: ${username}\n\nPassword: ${password}\n\nPrivate local credentials. Do not commit or share.\n`,{flag:'wx',mode:0o600});
console.log('Demo login saved to private .local/access.md (0600); password was not printed.');
