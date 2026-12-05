import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,stat,symlink,chmod,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runSetup,checkSummary,formatSummary} from '../scripts/endute-setup.mjs';
import {loadTs} from './helpers/load-ts.mjs';
const KEY='edk_abcdefgh_'+'A'.repeat(43),WH='whsec_'+'b'.repeat(24),OWNER='11111111-1111-4111-8111-111111111111';
const fakeFetch=(log=[])=>async(url,init)=>{log.push([String(url),init.headers.Authorization]);
 const body=String(url).endsWith('/connections')?[{id:'c1',institution:'Barclays',status:'linked',sandbox:false},{id:'c2',institution:'Endute Sandbox Bank',status:'linked',sandbox:true}]:[{id:'a1',account_type:'current',balance:'123.45',masked_identifier:'**1234'},{id:'a2',account_type:'current'},{id:'a3',account_type:'credit_card'}];
 return new Response(JSON.stringify(body),{status:200});};
const dir=async()=>{const d=await mkdtemp(join(tmpdir(),'endute-setup-'));return d;};
const collect=()=>{const lines=[];return {lines,log:m=>lines.push(m)};};
test('absent key: prompts, writes 0600, never prints it, test call prints counts only',async()=>{
 const root=await dir(),out=collect(),calls=[],answers=[KEY,'',  'someone'];
 await runSetup({root,prompt:async()=>answers.shift(),fetchImpl:fakeFetch(calls),resolveOwner:()=>OWNER,log:out.log});
 const s=await stat(join(root,'.local/endute.key'));assert.equal(s.mode&0o777,0o600);assert.equal((await readFile(join(root,'.local/endute.key'),'utf8')).trim(),KEY);
 const marker=JSON.parse(await readFile(join(root,'.local/endute-enabled.json'),'utf8'));assert.equal(marker.ownerId,OWNER);assert.equal(marker.webhook,false);
 assert.ok(!out.lines.join('\n').includes(KEY));assert.match(out.lines.join('\n'),/2 connection/);assert.equal(calls.length,1);assert.match(calls[0][0],/\/v1\/connections$/);
 await rm(root,{recursive:true});
});
test('invalid key format is rejected and nothing is written',async()=>{
 const root=await dir();await assert.rejects(runSetup({root,prompt:async()=>'nope',fetchImpl:fakeFetch(),log:()=>{}}),/does not look like/);
 await assert.rejects(stat(join(root,'.local/endute.key')),{code:'ENOENT'});await rm(root,{recursive:true});
});
test('an existing key file is accepted (trailing whitespace trimmed) without prompting for it',async()=>{
 const root=await dir();await mkdir(join(root,'.local'),{mode:0o700});await writeFile(join(root,'.local/endute.key'),KEY+' \n',{mode:0o600});
 const asked=[],answers=['',OWNER&&'someone'];
 await runSetup({root,prompt:async p=>{asked.push(p);return answers.shift();},fetchImpl:fakeFetch(),resolveOwner:()=>OWNER,log:()=>{}});
 assert.ok(!asked.some(p=>/API key/.test(p)));assert.equal((await readFile(join(root,'.local/endute.key'),'utf8')),KEY+' \n','file untouched');await rm(root,{recursive:true});
});
test('existing key with group/other bits, a symlink or a bad format is refused',async()=>{
 const root=await dir();await mkdir(join(root,'.local'),{mode:0o700});const f=join(root,'.local/endute.key');
 await writeFile(f,KEY,{mode:0o600});await chmod(f,0o640);await assert.rejects(runSetup({root,argv:['--check'],fetchImpl:fakeFetch(),log:()=>{}}),/readable by others/);
 await rm(f);await writeFile(join(root,'real'),KEY,{mode:0o600});await symlink(join(root,'real'),f);await assert.rejects(runSetup({root,argv:['--check'],fetchImpl:fakeFetch(),log:()=>{}}),/symbolic link/);
 await rm(f);await writeFile(f,'edk_short',{mode:0o600});await assert.rejects(runSetup({root,argv:['--check'],fetchImpl:fakeFetch(),log:()=>{}}),/expected format|unexpected size/);await rm(root,{recursive:true});
});
test('--check prints only counts, institution names, status, sandbox flag and account types',async()=>{
 const root=await dir();await mkdir(join(root,'.local'),{mode:0o700});await writeFile(join(root,'.local/endute.key'),KEY,{mode:0o600});
 const out=collect(),calls=[];await runSetup({root,argv:['--check'],fetchImpl:fakeFetch(calls),log:out.log});
 const text=out.lines.join('\n');
 assert.equal(calls.length,2);assert.match(calls[0][0],/\/v1\/connections$/);assert.match(calls[1][0],/\/v1\/accounts$/);assert.match(calls[0][1],/^Bearer edk_/);
 assert.match(text,/Connections: 2/);assert.match(text,/Barclays · linked · sandbox: no/);assert.match(text,/Endute Sandbox Bank · linked · sandbox: yes/);assert.match(text,/Accounts: 3/);assert.match(text,/current: 2/);assert.match(text,/credit_card: 1/);
 for(const secret of [KEY,'123.45','**1234','c1','a1'])assert.ok(!text.includes(secret),secret);
 await assert.rejects(stat(join(root,'.local/endute-enabled.json')),{code:'ENOENT'},'--check writes nothing');
 await rm(root,{recursive:true});
});
test('--check without a key does not prompt or write',async()=>{
 const root=await dir();await assert.rejects(runSetup({root,argv:['--check'],prompt:async()=>{throw new Error('prompted');},fetchImpl:fakeFetch(),log:()=>{}}),/No .local\/endute.key/);await rm(root,{recursive:true});
});
test('optional webhook secret is stored 0600 and validated',async()=>{
 const root=await dir(),answers=[KEY,WH,'someone'];
 await runSetup({root,prompt:async()=>answers.shift(),fetchImpl:fakeFetch(),resolveOwner:()=>OWNER,log:()=>{}});
 assert.equal((await stat(join(root,'.local/endute-webhook.key'))).mode&0o777,0o600);assert.equal(JSON.parse(await readFile(join(root,'.local/endute-enabled.json'),'utf8')).webhook,true);
 const root2=await dir();await assert.rejects(runSetup({root:root2,prompt:(a=>{const q=[KEY,'bad'];return async()=>q.shift();})(),fetchImpl:fakeFetch(),log:()=>{}}),/webhook secret/);
 await rm(root,{recursive:true});await rm(root2,{recursive:true});
});
test('unknown arguments are refused',async()=>{const root=await dir();await assert.rejects(runSetup({root,argv:['--key','x']}),/Usage/);await rm(root,{recursive:true});});
test('consent reminders, live-via-Endute matching and security wording',()=>{
 const {consentReminders}=loadTs('lib/server/endute/consent.ts');const m=loadTs('lib/endute/model.ts');
 const acc=(due,extra={})=>({institution:'Barclays',consentRenewalDue:due,...extra});
 assert.equal(consentReminders([acc('2026-12-11')],'2026-12-04').length,1);assert.match(consentReminders([acc('2026-12-11')],'2026-12-04')[0].key,/:7$/);
 assert.match(consentReminders([acc('2026-12-05')],'2026-12-04')[0].key,/:1$/);assert.equal(consentReminders([acc('2026-12-12')],'2026-12-04').length,0);
 assert.equal(consentReminders([acc('2026-12-03')],'2026-12-04').length,0);assert.equal(consentReminders([acc('2026-12-06',{sandbox:true})],'2026-12-04').length,0);
 assert.equal(consentReminders([acc('2026-12-06'),acc('2026-12-06')],'2026-12-04').length,1,'one per institution and date');
 const st={configured:true,ready:true,phase:'active',connections:[{institution:'Barclays',status:'linked'},{institution:'Halifax',status:'suspended'}],accounts:[]};
 assert.equal(m.isLiveViaEndute(st,'Barclays'),true);assert.equal(m.isLiveViaEndute(st,'Halifax'),false);assert.equal(m.isLiveViaEndute(st,'Lloyds'),false);assert.equal(m.isLiveViaEndute({...st,configured:false},'Barclays'),false);assert.equal(m.isLiveViaEndute({...st,phase:'disconnected'},'Barclays'),false);assert.equal(m.isLiveViaEndute(null,'Barclays'),false);
 assert.match(m.renewalText('2027-02-12'),/^Renew access in Endute by 12 Feb 2027$/);assert.match(m.enduteSecurityRow({configured:false,ready:false}),/Not configured/);
});
test('a webhook secret placed after setup flips the marker flag on the next run (and back if removed)',async()=>{
 const root=await dir(),answers=[KEY,'','someone'];
 await runSetup({root,prompt:async()=>answers.shift(),fetchImpl:fakeFetch(),resolveOwner:()=>OWNER,log:()=>{}});
 const marker=join(root,'.local/endute-enabled.json');assert.equal(JSON.parse(await readFile(marker,'utf8')).webhook,false);
 await writeFile(join(root,'.local/endute-webhook.key'),WH+'\n',{mode:0o600});
 const out=collect();await runSetup({root,prompt:async()=>{throw new Error('should not prompt');},fetchImpl:fakeFetch(),log:out.log});
 const m=JSON.parse(await readFile(marker,'utf8'));assert.equal(m.webhook,true);assert.equal(m.ownerId,OWNER);assert.equal((await stat(marker)).mode&0o777,0o600);assert.match(out.lines.join('\n'),/Webhook setting updated/);
 await rm(root,{recursive:true});
});
