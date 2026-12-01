import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,stat,access,rm,truncate} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {randomBytes} from 'node:crypto';
import {encryptBackup,decryptBackup,BACKUP_HEADER} from '../scripts/backup-format.mjs';
const absent=async p=>{await assert.rejects(access(p),{code:'ENOENT'});};
async function fixture(work){const dir=await mkdtemp(join(tmpdir(),'veloquid-backup-check-'));try{await work(dir);}finally{await rm(dir,{recursive:true,force:true});}}
test('backup round trip authenticates and preserves private permissions',()=>fixture(async dir=>{
 const key=randomBytes(32),source=Buffer.from('PGDMP synthetic fixture\n'),encrypted=join(dir,'backup.aesgcm'),plain=join(dir,'restored.dump');
 await encryptBackup(Readable.from(source),encrypted,key);const bytes=await readFile(encrypted);
 assert.equal(bytes.includes(source),false);assert.ok(bytes.subarray(0,BACKUP_HEADER.length).equals(BACKUP_HEADER));
 await decryptBackup(encrypted,plain,key);assert.deepEqual(await readFile(plain),source);
 assert.equal((await stat(encrypted)).mode&0o777,0o600);assert.equal((await stat(plain)).mode&0o777,0o600);await absent(plain+'.part');
}));
test('wrong key and altered ciphertext/tag/header cannot publish restore output',()=>fixture(async dir=>{
 const key=randomBytes(32),path=join(dir,'backup.aesgcm');await encryptBackup(Readable.from(Buffer.from('Synthetic dump payload')),path,key);const original=await readFile(path);
 await assert.rejects(decryptBackup(path,join(dir,'wrong'),randomBytes(32)));await absent(join(dir,'wrong'));await absent(join(dir,'wrong.part'));
 for(const [name,index]of [['header',0],['cipher',BACKUP_HEADER.length+12],['tag',original.length-1]]){
  const bytes=Buffer.from(original);bytes[index]^=1;const input=join(dir,name+'.aesgcm'),output=join(dir,name+'.dump');await writeFile(input,bytes);
  await assert.rejects(decryptBackup(input,output,key));await absent(output);await absent(output+'.part');
 }
}));
test('truncated and oversized backup inputs fail before restore publication',()=>fixture(async dir=>{
 const key=randomBytes(32),input=join(dir,'short'),output=join(dir,'restored');await writeFile(input,'bad');await assert.rejects(decryptBackup(input,output,key));await absent(output);await truncate(input,256*1024*1024+1);await assert.rejects(decryptBackup(input,output,key));await absent(output);
}));
test('existing backup and restore destinations are never overwritten',()=>fixture(async dir=>{
 const key=randomBytes(32),input=join(dir,'backup'),out=join(dir,'existing');await encryptBackup(Readable.from('fixture'),input,key);const before=await readFile(input);
 await assert.rejects(encryptBackup(Readable.from('replace'),input,key));assert.deepEqual(await readFile(input),before);
 await writeFile(out,'keep');await assert.rejects(decryptBackup(input,out,key));assert.equal(await readFile(out,'utf8'),'keep');await absent(out+'.part');
}));
test('empty backups and broken streams do not bypass authentication',()=>fixture(async dir=>{
 const key=randomBytes(32),encrypted=join(dir,'empty'),out=join(dir,'plain');await encryptBackup(Readable.from([]),encrypted,key);await decryptBackup(encrypted,out,key);assert.equal((await readFile(out)).length,0);
 const broken=Readable.from((async function*(){yield 'partial';throw new Error('fixture failure');})());const dest=join(dir,'broken');await assert.rejects(encryptBackup(broken,dest,key));await absent(dest);
}));
