// Explicit local operation: creates the VAPID key pair for Web Push. The private key goes only to
// .local/vapid.key (mode 0600, created exclusively) and is never printed. Never regenerate once devices subscribed:
// existing subscriptions are bound to the public key. Safe to re-run after an interrupted run: if the private key
// exists but the public key or marker is missing, the public key is derived from the existing private key.
import {constants} from 'node:fs';
import {mkdir,lstat,open} from 'node:fs/promises';
import {createECDH} from 'node:crypto';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),folder=join(root,'.local');
if(process.argv.length!==2)throw Error('Usage: node scripts/push-setup.mjs');
await mkdir(folder,{mode:0o700,recursive:true});
const stat=await lstat(folder);if(!stat.isDirectory()||stat.isSymbolicLink()||stat.uid!==process.getuid()||(stat.mode&0o077))throw Error('Private .local folder must be owned by you with mode 0700');
const exists=async name=>{try{await lstat(join(folder,name));return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}};
const readSmall=async name=>{const f=await open(join(folder,name),constants.O_RDONLY|constants.O_NOFOLLOW);try{const s=await f.stat();if(!s.isFile()||s.size>400)throw Error('Unexpected file '+name);return (await f.readFile('utf8')).trim();}finally{await f.close();}};
const writeNew=async(name,text,exclusive)=>{const f=await open(join(folder,name),constants.O_WRONLY|constants.O_CREAT|constants.O_NOFOLLOW|(exclusive?constants.O_EXCL:constants.O_TRUNC),0o600);try{await f.writeFile(text);await f.sync();}finally{await f.close();}};
const publicOf=d=>{const ecdh=createECDH('prime256v1');ecdh.setPrivateKey(Buffer.from(d,'base64url'));return ecdh.getPublicKey().toString('base64url');};
const hadKey=await exists('vapid.key'),hadPub=await exists('vapid.pub'),hadMarker=await exists('push-enabled.json');
if(hadKey&&hadPub&&hadMarker)throw Error('Push is already set up; nothing was changed. Existing device subscriptions depend on .local/vapid.key.');
let d;
if(hadKey){d=await readSmall('vapid.key');if(!/^[A-Za-z0-9_-]{43}$/.test(d))throw Error('.local/vapid.key is not a valid VAPID private key; it was not changed.');}
else{const ecdh=createECDH('prime256v1');ecdh.generateKeys();const raw=ecdh.getPrivateKey();d=Buffer.concat([Buffer.alloc(32-raw.length),raw]).toString('base64url');await writeNew('vapid.key',d,true);}
const pub=publicOf(d);
if(hadPub){if((await readSmall('vapid.pub'))!==pub)throw Error('.local/vapid.pub does not match .local/vapid.key; nothing was overwritten.');}
else await writeNew('vapid.pub',pub+'\n',false);
if(!hadMarker)await writeNew('push-enabled.json',JSON.stringify({enabled:true,updatedAt:new Date().toISOString()})+'\n',false);
console.log(hadKey?'Push setup completed from the existing private key (not shown). Next: node scripts/monzo-deployment.mjs deploy':'Push keys created in .local (private key not shown). Next: node scripts/monzo-deployment.mjs deploy');
