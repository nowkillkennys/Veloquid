import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,readFile,lstat,rm,symlink} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {writePrivateMonzo,monzoComposeFiles,validateMonzoConfig} from '../scripts/monzo-setup.mjs';
const config={clientId:'oauth_fixture',clientSecret:'synthetic.secret-Ab_123',ownerId:'11111111-1111-4111-8111-111111111111',redirectUri:'http://127.0.0.1:13032/api/monzo/callback',confidential:true};
test('private setup preserves bytes, enforces 0700/0600 and refuses overwrite or symlinks',async()=>{
 const root=await mkdtemp(join(tmpdir(),'veloquid-monzo-test-'));try{await writePrivateMonzo(root,config);const file=join(root,'.local/monzo-client.json');assert.deepEqual(JSON.parse(await readFile(file,'utf8')),config);assert.equal((await lstat(file)).mode&0o777,0o600);assert.equal((await lstat(join(root,'.local'))).mode&0o777,0o700);await assert.rejects(writePrivateMonzo(root,{...config,clientSecret:'different'}));await rm(file);await symlink(join(root,'unrelated'),file);await assert.rejects(writePrivateMonzo(root,config));}finally{await rm(root,{recursive:true,force:true});}
});
test('setup rejects wrong client type/callback and deployment retains the other optional integration',()=>{
 assert.throws(()=>validateMonzoConfig({...config,confidential:false}));assert.throws(()=>validateMonzoConfig({...config,redirectUri:'http://example.com/api/monzo/callback'}));assert.throws(()=>validateMonzoConfig({...config,clientSecret:' secret '}));
 assert.deepEqual(monzoComposeFiles({ai:true,monzo:true}),['compose.yml','compose.ai.yml','compose.monzo.yml']);assert.deepEqual(monzoComposeFiles({ai:true,monzo:false}),['compose.yml','compose.ai.yml']);assert.deepEqual(monzoComposeFiles({ai:false,monzo:true}),['compose.yml','compose.monzo.yml']);
});
test('private prompt disables echo before readiness and restores terminal on completion',async()=>{
 const {PassThrough}=await import('node:stream'),{hiddenInput}=await import('../scripts/monzo-setup.mjs');const input=new PassThrough();input.isTTY=true;let raw=false;input.setRawMode=value=>{raw=value;};const output={isTTY:true,write(text){if(text.includes('hidden'))assert.equal(raw,true);this.text=(this.text||'')+text;}};
 const result=hiddenInput('Synthetic private value',{input,output});for(const char of 'synthetic.secret')input.emit('keypress',char,{});input.emit('keypress','',{name:'return'});assert.equal(await result,'synthetic.secret');assert.equal(raw,false);assert.equal(output.text.includes('synthetic.secret'),false);input.destroy();
});
