// Explicit local operation: creates the VAPID key pair for Web Push. The private key goes only to
// .local/vapid.key (mode 0600, created exclusively) and is never printed. Never regenerate once devices subscribed:
// existing subscriptions are bound to the public key.
import {constants} from 'node:fs';
import {mkdir,lstat,open,writeFile} from 'node:fs/promises';
import {generateKeyPairSync} from 'node:crypto';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),folder=join(root,'.local');
if(process.argv.length!==2)throw Error('Usage: node scripts/push-setup.mjs');
await mkdir(folder,{mode:0o700,recursive:true});
const stat=await lstat(folder);if(!stat.isDirectory()||stat.isSymbolicLink()||stat.uid!==process.getuid()||(stat.mode&0o077))throw Error('Private .local folder must be owned by you with mode 0700');
const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const pub=Buffer.from(publicKey.export({format:'jwk'}).x+'','base64url'),y=Buffer.from(publicKey.export({format:'jwk'}).y+'','base64url');
const raw=Buffer.concat([Buffer.from([4]),pub,y]).toString('base64url');
const d=privateKey.export({format:'jwk'}).d;
let file;
try{file=await open(join(folder,'vapid.key'),constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);}
catch(e){if(e.code==='EEXIST')throw Error('.local/vapid.key already exists; it was not replaced. Existing device subscriptions depend on it.');throw e;}
try{await file.writeFile(d);await file.sync();}finally{await file.close();}
await writeFile(join(folder,'vapid.pub'),raw+'\n',{mode:0o600});
await writeFile(join(folder,'push-enabled.json'),JSON.stringify({enabled:true,updatedAt:new Date().toISOString()})+'\n',{mode:0o600});
console.log('Push keys created in .local (private key not shown). Public key is not secret but stays in .local/vapid.pub. Next: node scripts/monzo-deployment.mjs deploy');
