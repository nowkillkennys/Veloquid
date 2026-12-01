// Version1 envelope shared by backup creation and isolated restore verification.
// Decryption authenticates a private temporary file before publishing its path.
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {open,rm,link} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
export const BACKUP_HEADER=Buffer.from('VELOQUID-BACKUP-v1\n');
const validateKey=key=>{if(!Buffer.isBuffer(key)||key.length!==32)throw new Error('Backup key is invalid');};
export async function encryptBackup(source,destination,key){
 validateKey(key);let created=false;
 try{
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(BACKUP_HEADER);
  const file=await open(destination,'wx',0o600);created=true;
  try{await file.writeFile(Buffer.concat([BACKUP_HEADER,iv]));}finally{await file.close();}
  await pipeline(source,cipher,createWriteStream(destination,{flags:'a',mode:0o600}));
  const tail=await open(destination,'a',0o600);try{await tail.writeFile(cipher.getAuthTag());}finally{await tail.close();}
 }catch{if(created)await rm(destination,{force:true});throw new Error('Encrypted backup failed');}
}
export async function decryptBackup(source,destination,key){
 validateKey(key);let partCreated=false;
 const partial=destination+'.part';let input;
 try{
  input=await open(source,'r');const {size}=await input.stat(),prefix=BACKUP_HEADER.length+12;
  if(size<prefix+16||size>256*1024*1024)throw new Error();
  const head=Buffer.alloc(prefix),tag=Buffer.alloc(16);
  if((await input.read(head,0,prefix,0)).bytesRead!==prefix||(await input.read(tag,0,16,size-16)).bytesRead!==16||!head.subarray(0,BACKUP_HEADER.length).equals(BACKUP_HEADER))throw new Error();
  const decipher=createDecipheriv('aes-256-gcm',key,head.subarray(BACKUP_HEADER.length));
  decipher.setAAD(BACKUP_HEADER);decipher.setAuthTag(tag);
  const part=await open(partial,'wx',0o600);partCreated=true;await part.close();
  if(size===prefix+16){decipher.final();}
  else await pipeline(createReadStream(source,{start:prefix,end:size-17}),decipher,createWriteStream(partial,{flags:'a',mode:0o600}));
  // Atomic no-overwrite publication only after the GCM tag has been verified.
  await link(partial,destination);await rm(partial);partCreated=false;
  return destination;
 }catch{if(partCreated)await rm(partial,{force:true});throw new Error('Backup authentication or restore preparation failed');}
 finally{await input?.close();}
}
