import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat, chmod, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveKey, readKey, runSyntheticCheck, connectionError, createSdkInvoker } from '../scripts/gemini-connection.mjs';

test('key setup is private, does not overwrite and rejects unsafe reads', async () => {
  const root = await mkdtemp(join(tmpdir(), 'veloquid-ai-test-'));
  try {
    const file = join(root, 'private', 'gemini.key');
    const key = 'synthetic-not-a-real-key-123456789';
    await saveKey(file, key);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.equal((await stat(join(root,'private'))).mode & 0o777, 0o700);
    assert.equal(await readKey(file), key);
    await assert.rejects(saveKey(file, 'synthetic-replacement-key-123456789'));
    assert.equal(await readFile(file,'utf8'), key);
    await chmod(file, 0o644);
    await assert.rejects(readKey(file));
    await chmod(file, 0o600);
    const link = join(root,'key-link');
    await symlink(file, link);
    await assert.rejects(readKey(link));
    for (const invalid of ['', 'short', key+'\n', key+'\0']) await assert.rejects(saveKey(join(root,'invalid'),invalid));
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('opaque dotted authorization keys longer than legacy keys round trip privately', async () => {
  const root = await mkdtemp(join(tmpdir(), 'veloquid-ai-auth-test-'));
  try {
    const file = join(root,'gemini.key');
    const key = 'AQ.Ab' + 'synthetic_only-'.repeat(40) + '.part_two+/=';
    await saveKey(file,key);
    assert.equal(await readKey(file),key);
    for (const invalid of [key+' ',key+'\t',key+'\r',key+'\x1b',key+'é','x'.repeat(4097)]) {
      await assert.rejects(saveKey(join(root,'invalid'),invalid));
    }
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('synthetic connection has explicit consent, fixed input and one bounded call', async () => {
  let calls = 0;
  const invoke = async input => {
    calls++;
    assert.equal(input.maxRetries, 0);
    assert.equal(input.maxOutputTokens, 256);
    assert.ok(input.abortSignal instanceof AbortSignal);
    assert.match(input.prompt, /synthetic-subscription/);
    assert.equal(input.prompt.includes('secret'), false);
    assert.equal(Object.hasOwn(input, 'tools'), false);
    return {output:{action:'review_subscription',evidenceId:'synthetic-subscription'}};
  };
  await assert.rejects(runSyntheticCheck({consent:false},invoke));
  assert.equal(calls,0);
  const result = await runSyntheticCheck({consent:true},invoke);
  assert.equal(calls,1);
  assert.equal(result.status,'connected');
  assert.match(result.example,/£12/);
  assert.match(result.example,/£144/);
  assert.equal(result.synthetic,true);
});

test('invalid output and provider failures are rejected without retry or diagnostics', async () => {
  for (const output of [null,{}, {action:'pay_card',evidenceId:'synthetic-subscription'},
    {action:'review_subscription',evidenceId:'other'},
    {action:'review_subscription',evidenceId:'synthetic-subscription',html:'unsafe'}]) {
    await assert.rejects(runSyntheticCheck({consent:true},async()=>({output})));
  }
  let calls=0;
  await assert.rejects(runSyntheticCheck({consent:true},async()=>{calls++;throw new Error('private-key-and-provider-diagnostic');}));
  assert.equal(calls,1);
  const message = connectionError(new Error('private-key-and-provider-diagnostic'));
  assert.equal(message.includes('private-key'),false);
});

test('real SDK transport uses Google headers and constrained output with fictional input only', async () => {
  let calls=0;
  const invoke = await createSdkInvoker('synthetic-api-key-1234567890', async (url,init) => {
    calls++;
    assert.equal(new URL(url).hostname,'generativelanguage.googleapis.com');
    assert.equal(new URL(url).searchParams.has('key'),false);
    assert.equal(new Headers(init.headers).get('x-goog-api-key'),'synthetic-api-key-1234567890');
    const body = JSON.parse(init.body);
    assert.equal(body.tools,undefined);
    assert.equal(body.generationConfig.maxOutputTokens,256);
    assert.equal(body.generationConfig.responseMimeType,'application/json');
    assert.match(JSON.stringify(body.contents),/fictional/);
    return new Response(JSON.stringify({candidates:[{content:{role:'model',parts:[{text:JSON.stringify({action:'review_subscription',evidenceId:'synthetic-subscription'})}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:60,candidatesTokenCount:20,totalTokenCount:80}}),{status:200,headers:{'content-type':'application/json'}});
  });
  assert.equal((await runSyntheticCheck({consent:true},invoke)).status,'connected');
  assert.equal(calls,1);
});
