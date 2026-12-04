import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,readFile,stat,rm,unlink,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {monzoComposeFiles} from '../scripts/monzo-setup.mjs';
const webpush=createRequire(import.meta.url)('web-push');
test('monzoComposeFiles adds the push override in order and omits it by default',()=>{
 assert.deepEqual(monzoComposeFiles({ai:true,monzo:true,push:true}),['compose.yml','compose.ai.yml','compose.monzo.yml','compose.push.yml']);
 assert.deepEqual(monzoComposeFiles({ai:false,monzo:false,push:true}),['compose.yml','compose.push.yml']);
 assert.ok(!monzoComposeFiles({ai:true,monzo:true}).includes('compose.push.yml'));
});
test('push-setup writes a valid VAPID pair with private permissions, hides the private key and never overwrites',async()=>{
 const root=await mkdtemp(join(tmpdir(),'veloquid-push-test-'));
 try{
  await mkdir(join(root,'scripts'));await copyFile(new URL('../scripts/push-setup.mjs',import.meta.url),join(root,'scripts/push-setup.mjs'));
  const run=()=>spawnSync(process.execPath,[join(root,'scripts/push-setup.mjs')],{encoding:'utf8',cwd:root});
  const first=run();assert.equal(first.status,0,first.stderr);
  const priv=(await readFile(join(root,'.local/vapid.key'),'utf8')).trim(),pub=(await readFile(join(root,'.local/vapid.pub'),'utf8')).trim();
  assert.match(priv,/^[A-Za-z0-9_-]{43}$/);assert.match(pub,/^[A-Za-z0-9_-]{87}$/);
  assert.equal(Buffer.from(pub,'base64url')[0],4);
  assert.equal((await stat(join(root,'.local/vapid.key'))).mode&0o777,0o600);
  assert.ok(!first.stdout.includes(priv)&&!first.stderr.includes(priv),'private key is never printed');
  webpush.setVapidDetails('https://veloquid.example',pub,priv);
  const second=run();assert.notEqual(second.status,0);assert.equal((await readFile(join(root,'.local/vapid.key'),'utf8')).trim(),priv);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('push-setup recovers from an interrupted run by deriving the public key, and refuses mismatches and symlinks',async()=>{
 const root=await mkdtemp(join(tmpdir(),'veloquid-push-test-'));
 try{
  await mkdir(join(root,'scripts'));await copyFile(new URL('../scripts/push-setup.mjs',import.meta.url),join(root,'scripts/push-setup.mjs'));
  const run=()=>spawnSync(process.execPath,[join(root,'scripts/push-setup.mjs')],{encoding:'utf8',cwd:root});
  assert.equal(run().status,0);
  const priv=(await readFile(join(root,'.local/vapid.key'),'utf8')).trim(),pub=(await readFile(join(root,'.local/vapid.pub'),'utf8')).trim();
  await unlink(join(root,'.local/vapid.pub'));await unlink(join(root,'.local/push-enabled.json'));
  const r=run();assert.equal(r.status,0,r.stderr);assert.ok(!r.stdout.includes(priv));
  assert.equal((await readFile(join(root,'.local/vapid.pub'),'utf8')).trim(),pub,'same public key derived');
  assert.equal((await readFile(join(root,'.local/vapid.key'),'utf8')).trim(),priv,'private key untouched');
  assert.equal((await stat(join(root,'.local/vapid.pub'))).mode&0o777,0o600);
  webpush.setVapidDetails('https://veloquid.example',pub,priv);
  assert.notEqual(run().status,0,'fully set up: refuses');
  await unlink(join(root,'.local/push-enabled.json'));await writeFile(join(root,'.local/vapid.pub'),'A'.repeat(87)+'\n');
  assert.notEqual(run().status,0,'mismatched public key is not overwritten');
  await unlink(join(root,'.local/vapid.pub'));await symlink('/tmp/elsewhere',join(root,'.local/vapid.pub'));
  assert.notEqual(run().status,0,'symlink target is not followed');
 }finally{await rm(root,{recursive:true,force:true});}
});
