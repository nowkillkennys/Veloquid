import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const sources = await Promise.all(['session-bridge', 'connected-commands'].map(name => readFile(new URL(`../ui/${name}.js`, import.meta.url), 'utf8')));
// Browser shims only: both production scripts execute unchanged in their shared global scope.
async function fixture(kind) {
  const storage = new Map(), receipts = new Map(), posts = [], messages = [], redirects = [], reads = [];
  let mode = '', refreshFails = false, owner = 'synthetic-owner', release;
  const node = { textContent: '', appendChild() {}, querySelector() { return this; }, replaceChildren() {}, classList: { add() {}, remove() {} } };
  const context = vm.createContext({
    crypto: { randomUUID }, structuredClone, console, FormData,
    sessionStorage: { getItem: key => storage.get(key) ?? null, setItem: (key,value) => storage.set(key,value), removeItem: key => storage.delete(key) },
    document: { body: node, querySelector: () => node, querySelectorAll: () => [], addEventListener() {}, createElement: () => node },
    location: { replace: path => redirects.push(path) },
    accounts: [], seedAccounts: [], render() {}, openBankForm() {}, $: () => node,
    names: {}, featureTitles: {}, extraTitles: {}, flowHeader() {}, page: 'accounts',
    selectedBank: { name: 'Manual', key: 'manual' }, flowMethod: 'manual', flowDraft: { name: 'Synthetic', balance: '1' }, flowType: 'Current account', flowCommitted: false,
    flowGo() {}, toast: message => messages.push(message),
    fetch: async (path, options) => {
      const response = (status, data) => ({ status, ok: status < 400, json: async () => data });
      if (path === '/api/auth/session') return response(200, { user: { id: owner } });
      if (options.method === 'POST') {
        const key = options.headers['Idempotency-Key'];
        posts.push({ key, body: options.body });
        if (mode === 'hold') await new Promise(resolve => { release = resolve; });
        if (mode === 'session') return response(409, { error: 'Sign-in changed. Reload.' });
        if (mode === 'network') throw new Error('Network failed');
        if (mode === 'stale') return response(409, { error: 'Version stale' });
        receipts.set(key, { ids: [] });
        if (mode === 'lost') throw new Error('Response lost');
        return response(200, { ids: [] });
      }
      reads.push(path);
      if (path.includes('?command=')) return response(200, { receipt: receipts.get(path.split('=')[1]) ?? null });
      if (refreshFails) throw new Error('Refresh failed');
      return response(200, { accounts: [] });
    },
  });
  context.window = context;
  context.addEventListener = () => {};
  vm.runInContext(sources[0], context);
  vm.runInContext(sources[1], context);
  const mount = () => context.veloquidUiMount({ user: { id: 'synthetic-owner' }, accounts: [] });
  await mount();
  const submit = () => kind === 'connected'
    ? context.veloquidConnectedCommand('ledger', '/api/ledger-commands', { amount: context.flowDraft.balance }, async () => { await context.veloquidWorkspace.request('/api/accounts'); })
    : context.veloquidSaveFlow();
  const attempt = async () => { try { return await submit(); } catch (error) { messages.push(error.message); } };
  return { context, storage, receipts, posts, messages, redirects, reads, mount, submit, attempt,
    mode: value => { mode = value; }, refreshFails: value => { refreshFails = value; },
    release: () => release(), changeOwner: () => { owner = 'another-owner'; } };
}

for (const kind of ['connected', 'account']) {
  test(`${kind}: lost POST response recovers receipt without duplicate`, async () => {
    const f = await fixture(kind); f.mode('lost'); await f.attempt();
    assert.equal(f.posts.length, 1); assert.equal(f.storage.size, 1);
    assert.deepEqual([...f.storage.values()], [f.posts[0].key]);
    f.mode(''); await f.attempt();
    assert.equal(f.posts.length, 1); assert.equal(f.storage.size, 0);
    assert.match(f.messages.at(-1), /earlier change was saved/i);
  });
  test(`${kind}: uncommitted network error retries original key`, async () => {
    const f = await fixture(kind); f.mode('network'); await f.attempt();
    f.mode(''); await f.attempt();
    assert.equal(f.posts.length, 2); assert.equal(f.posts[0].key, f.posts[1].key); assert.equal(f.storage.size, 0);
  });
  test(`${kind}: stale 409 refreshes and clears pending command`, async () => {
    const f = await fixture(kind); f.mode('stale'); await f.attempt();
    assert.equal(f.storage.size, 0); assert.match(f.messages.at(-1), /Version stale/);
    assert.equal(f.reads.at(-1), '/api/accounts');
    f.mode(''); await f.attempt(); assert.equal(f.posts.length, 2); assert.notEqual(f.posts[0].key, f.posts[1].key);
  });
  test(`${kind}: changed payload while uncertain is rejected`, async () => {
    const f = await fixture(kind); f.mode('network'); await f.attempt();
    f.context.flowDraft.balance = '2'; await f.attempt();
    assert.equal(f.posts.length, 1); assert.match(f.messages.at(-1), /Retry the original change/);
  });
  test(`${kind}: saved change with failed refresh recovers on remount`, async () => {
    const f = await fixture(kind); f.refreshFails(true); await f.attempt();
    assert.equal(f.posts.length, 1); assert.equal(f.storage.size, 1); assert.match(f.messages.at(-1), /Change saved/);
    f.refreshFails(false);
    if (kind === 'account') await f.mount(); else await f.attempt();
    assert.equal(f.posts.length, 1); assert.equal(f.storage.size, 0);
  });
  test(`${kind}: duplicate click while POST pending sends once`, async () => {
    const f = await fixture(kind); f.mode('hold'); const first = f.attempt();
    for (let i = 0; i < 30 && !f.posts.length; i++) await Promise.resolve();
    assert.equal(f.posts.length, 1); await f.attempt(); assert.equal(f.posts.length, 1);
    f.mode(''); f.release(); await first; assert.equal(f.storage.size, 0);
  });
  test(`${kind}: changed owner preflight blocks POST`, async () => {
    const f = await fixture(kind); f.changeOwner(); await f.attempt();
    assert.equal(f.posts.length, 0); assert.deepEqual(f.redirects, ['/login']);
    assert.equal(f.storage.size, 0);
  });
  test(`${kind}: changed session mid request clears private UI and redirects`, async () => {
    const f = await fixture(kind); f.context.accounts.push({ id: 'private' }); f.mode('session'); await f.attempt();
    assert.deepEqual(f.redirects, ['/login']); assert.equal(f.context.accounts.length, 0); assert.equal(f.receipts.size, 0);
    assert.match(f.messages.at(-1), /Sign in again/);
  });
}
