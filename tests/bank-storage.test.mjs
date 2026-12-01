import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import pg from 'pg';
import { loadTs } from './helpers/load-ts.mjs';

// These URLs are injected exclusively by compose.verification.yml.
assert.ok(process.env.VERIFY_ADMIN_URL, 'Disposable verification database required');
const admin = new pg.Pool({ connectionString: process.env.VERIFY_ADMIN_URL });
const db = loadTs('lib/server/db.ts');
const storage = loadTs('lib/server/banking/storage.ts');
const runtime = loadTs('lib/server/banking/runtime-storage.ts');
const lifecycle = loadTs('lib/server/banking/lifecycle.ts');
const crypto = loadTs('lib/server/encryption.ts');
const owners = [randomUUID(), randomUUID()];
const run = (owner, fn) => db.forOwner(owner, fn);
const connection = (owner, id = randomUUID()) => {
  const now = new Date(Date.now() - 1000).toISOString();
  return { id, ownerId: owner, provider: 'plaid', environment: 'sandbox', state: 'awaiting_mapping', generation: 1,
    institutionLabel: 'Synthetic verification bank', secret: { provider: 'plaid', accessToken: 'synthetic-token', itemId: 'synthetic-item' },
    consentExpiresAt: null, lastSuccessfulSyncAt: null, createdAt: now, updatedAt: now };
};
const attempt = (owner, age = 2000) => {
  const state = randomBytes(32).toString('base64url');
  const created = Date.now() - age;
  return { state, data: { id: randomUUID(), ownerId: owner, provider: 'plaid', environment: 'sandbox',
    stateDigest: crypto.fingerprint({ purpose: 'bank-state-v1', state }), redirectUrl: 'https://verification.invalid/callback',
    createdAt: new Date(created).toISOString(), expiresAt: new Date(created + 600000).toISOString(), status: 'pending' } };
};
const emptyRuntime = () => ({ accounts: [], mappings: [], sources: [], cursor: null, job: null });
before(async () => {
  assert.equal((await admin.query("SELECT count(*)::int AS n FROM pg_tables WHERE tablename IN ('bank_connections','bank_authorisation_attempts','bank_runtime')")).rows[0].n, 3);
  for (const owner of owners) await admin.query('INSERT INTO app_users(id,username,password_hash) VALUES($1,$2,$3)', [owner, `verify-${randomUUID()}`, 'unused-test-hash']);
});
after(async () => { await Promise.all([admin.end(), db.financeDb().end(), db.authDb().end()]); });

test('encrypted connection round trip, redacted view and owner RLS', async () => {
  const c = connection(owners[0]);
  await run(owners[0], client => storage.insertConnection(client, c));
  assert.deepEqual((await run(owners[0], client => storage.loadConnection(client, owners[0], c.id))).data, c);
  const row = (await admin.query('SELECT payload FROM bank_connections WHERE user_id=$1 AND id=$2', [owners[0], c.id])).rows[0];
  assert.equal(JSON.stringify(row.payload).includes('synthetic-token'), false);
  assert.equal(await run(owners[1], client => storage.loadConnection(client, owners[1], c.id)), null);
  assert.equal((await run(owners[1], client => client.query('SELECT id FROM bank_connections WHERE user_id=$1', [owners[0]]))).rowCount, 0);
  await assert.rejects(run(owners[1], client => storage.loadConnection(client, owners[0], c.id)));
  const views = await run(owners[0], client => storage.listConnectionViews(client, owners[0]));
  assert.equal(Object.hasOwn(views.find(v => v.id === c.id), 'secret'), false);
});

test('AAD rejects cross-owner, resource and version replay', async () => {
  const c = connection(owners[0]);
  await run(owners[0], client => storage.insertConnection(client, c));
  const payload = (await admin.query('SELECT payload FROM bank_connections WHERE user_id=$1 AND id=$2', [owners[0], c.id])).rows[0].payload;
  for (const [owner, id, version] of [[owners[1], c.id, 1], [owners[0], randomUUID(), 1]]) {
    await admin.query('INSERT INTO bank_connections(user_id,id,payload,version) VALUES($1,$2,$3,$4)', [owner, id, payload, version]);
    await assert.rejects(run(owner, client => storage.loadConnection(client, owner, id)));
    await admin.query('DELETE FROM bank_connections WHERE user_id=$1 AND id=$2', [owner, id]);
  }
  await admin.query('UPDATE bank_connections SET version=2 WHERE user_id=$1 AND id=$2', [owners[0], c.id]);
  await assert.rejects(run(owners[0], client => storage.loadConnection(client, owners[0], c.id)));
  await admin.query('UPDATE bank_connections SET version=1 WHERE user_id=$1 AND id=$2', [owners[0], c.id]);
});

test('optimistic lifecycle write increments version and rejects stale generation', async () => {
  const c = connection(owners[0]);
  await run(owners[0], client => storage.insertConnection(client, c));
  const next = lifecycle.transitionConnection(c, 'connected');
  assert.equal((await run(owners[0], client => storage.saveConnection(client, owners[0], c.id, 1, 1, next))).version, 2);
  await assert.rejects(run(owners[0], client => storage.saveConnection(client, owners[0], c.id, 1, 1, next)), { status: 409 });
  assert.equal((await run(owners[0], client => storage.loadConnection(client, owners[0], c.id))).version, 2);
});

test('concurrent attempt completion creates exactly one connection', async () => {
  const a = attempt(owners[0]);
  await run(owners[0], client => storage.insertAttempt(client, a.data));
  const candidates = [connection(owners[0]), connection(owners[0])];
  const results = await Promise.allSettled(candidates.map(c => run(owners[0], client => storage.completeAttempt(client, owners[0], a.data.id, a.state, c))));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const rows = await admin.query('SELECT count(*)::int AS n FROM bank_connections WHERE user_id=$1 AND id=ANY($2::uuid[])', [owners[0], candidates.map(c => c.id)]);
  assert.equal(rows.rows[0].n, 1);
  assert.equal((await run(owners[0], client => storage.loadAttempt(client, owners[0], a.data.id))).data.status, 'consumed');
});

test('wrong state, expired attempt and failed insert leave attempt unchanged', async () => {
  const a = attempt(owners[0]);
  await run(owners[0], client => storage.insertAttempt(client, a.data));
  await assert.rejects(run(owners[0], client => storage.completeAttempt(client, owners[0], a.data.id, 'x'.repeat(43), connection(owners[0]))));
  const existing = connection(owners[0]);
  await run(owners[0], client => storage.insertConnection(client, existing));
  await assert.rejects(run(owners[0], client => storage.completeAttempt(client, owners[0], a.data.id, a.state, existing)));
  assert.equal((await run(owners[0], client => storage.loadAttempt(client, owners[0], a.data.id))).data.status, 'pending');
  const expired = attempt(owners[0], 700000);
  const payload = crypto.seal(expired.data, `veloquid:bank-attempt:v1:${owners[0]}:${expired.data.id}:1`);
  await admin.query('INSERT INTO bank_authorisation_attempts(user_id,id,payload,version) VALUES($1,$2,$3,1)', [owners[0], expired.data.id, payload]);
  const c = connection(owners[0]);
  await assert.rejects(run(owners[0], client => storage.completeAttempt(client, owners[0], expired.data.id, expired.state, c)));
  assert.equal(await run(owners[0], client => storage.loadConnection(client, owners[0], c.id)), null);
  assert.equal((await run(owners[0], client => storage.loadAttempt(client, owners[0], expired.data.id))).data.status, 'pending');
});

test('runtime round trip, optimistic writes, bounds and kind-bound AAD', async () => {
  const id = randomUUID(), data = emptyRuntime();
  assert.equal(await run(owners[0], c => runtime.storeRuntime(c, owners[0], id, 'connection', 0, data)), 1);
  assert.deepEqual(await run(owners[0], c => runtime.loadRuntime(c, owners[0], id, 'connection')), { version: 1, data });
  await assert.rejects(run(owners[0], c => runtime.storeRuntime(c, owners[0], id, 'connection', 0, data)));
  for (const invalid of [{ ...data, accounts: Array(101).fill({}) }, { ...data, sources: Array(1001).fill({}) }, { ...data, mappings: Array(101).fill({}) }, { ...data, cursor: 'x'.repeat(2 * 1024 * 1024) }])
    await assert.rejects(run(owners[0], c => runtime.storeRuntime(c, owners[0], randomUUID(), 'connection', 0, invalid)));
  await admin.query("INSERT INTO bank_runtime(user_id,id,kind,payload,version) SELECT user_id,id,'attempt',payload,version FROM bank_runtime WHERE user_id=$1 AND id=$2 AND kind='connection'", [owners[0], id]);
  await assert.rejects(run(owners[0], c => runtime.loadRuntime(c, owners[0], id, 'attempt')));
});

test('runtime rejects invalid attempt schema', async () => {
  await assert.rejects(run(owners[0], c => runtime.storeRuntime(c, owners[0], randomUUID(), 'attempt', 0, { phase: 'not-a-phase', start: null, connectionId: null })));
});

test('roles enforce finance isolation and auth denial for bank tables', async () => {
  for (const table of ['bank_connections', 'bank_authorisation_attempts', 'bank_runtime']) {
    await assert.rejects(db.authDb().query(`SELECT * FROM ${table} LIMIT 0`), { code: '42501' });
    await assert.rejects(db.financeDb().query(`DELETE FROM ${table} WHERE false`), { code: '42501' });
  }
  await assert.rejects(db.financeDb().query('SELECT password_hash FROM app_users LIMIT 0'), { code: '42501' });
  const id = randomUUID();
  await assert.rejects(run(owners[0], c => c.query('INSERT INTO bank_connections(user_id,id,payload,version) VALUES($1,$2,$3,1)', [owners[1], id, {}])), { code: '42501' });
});

test('invalid encryption configuration and swapped context fail closed', async () => {
  const key = process.env.VELOQUID_DATA_KEY;
  try {
    const payload = crypto.seal({ synthetic: true }, 'verification-a');
    assert.throws(() => crypto.open(payload, 'verification-b'));
    for (const value of ['', 'invalid', randomBytes(32).toString('base64')]) {
      process.env.VELOQUID_DATA_KEY = value;
      assert.throws(() => crypto.open(payload, 'verification-a'));
    }
  } finally { process.env.VELOQUID_DATA_KEY = key; }
});

const richRuntime = () => {
  const local = randomUUID();
  const last = { providerAccountId: 'synthetic-external-account', providerTransactionId: 'synthetic-external-transaction',
    currency: 'GBP', signedMinor: '-1234', status: 'booked', date: '2026-12-01', description: 'Synthetic payment' };
  return { accounts: [{ providerAccountId: last.providerAccountId, currency: 'GBP', kind: 'current', name: 'Synthetic current account',
    maskedIdentification: '1234', balance: { signedMinor: '10000', type: 'current', observedAt: '2026-12-01T12:00:00.000Z' } }],
    mappings: [{ providerAccountId: last.providerAccountId, accountId: local }],
    sources: [{ providerAccountId: last.providerAccountId, providerTransactionId: last.providerTransactionId, ledgerId: randomUUID(), status: 'booked', last }],
    cursor: 'synthetic-cursor', appliedBalances: [{ choiceId: 'a'.repeat(64), observedAt: '2026-12-01T12:00:00.000Z', accountId: local }],
    job: { state: 'queued', kind: 'sync', generation: 1, runAfter: '2026-12-01T12:00:00.000Z', leaseToken: null, leaseUntil: null, attempts: 0, error: null } };
};

test('valid attempt phases and provider handshakes round trip', async () => {
  const plaid = { provider: 'plaid', linkToken: 'synthetic-link', hostedLinkUrl: 'https://secure.plaid.com/hl/synthetic' };
  const enable = { provider: 'enable-banking', authorizationUrl: 'https://verification.invalid/authorize?synthetic=true' };
  const records = [
    { phase: 'starting', start: null, connectionId: null },
    { phase: 'ready', start: plaid, connectionId: null },
    { phase: 'ready', start: enable, connectionId: null },
    { phase: 'exchanging', start: plaid, connectionId: null },
    { phase: 'uncertain', start: null, connectionId: null },
    { phase: 'uncertain', start: enable, connectionId: null },
    { phase: 'finished', start: null, connectionId: randomUUID() },
  ];
  for (const data of records) {
    const id = randomUUID();
    await run(owners[0], c => runtime.storeRuntime(c, owners[0], id, 'attempt', 0, data));
    assert.deepEqual((await run(owners[0], c => runtime.loadRuntime(c, owners[0], id, 'attempt'))).data, data);
  }
});

for (const [name, data] of [
  ['ready without handshake', { phase: 'ready', start: null, connectionId: null }],
  ['finished without connection id', { phase: 'finished', start: null, connectionId: null }],
  ['unknown attempt properties', { phase: 'starting', start: null, connectionId: null, extra: true }],
  ['provider mismatched handshake', { phase: 'ready', start: { provider: 'plaid', authorizationUrl: 'https://verification.invalid' }, connectionId: null }],
]) test(`runtime rejects ${name}`, async () => {
  const id = randomUUID();
  await assert.rejects(run(owners[0], c => runtime.storeRuntime(c, owners[0], id, 'attempt', 0, data)));
  assert.equal(await run(owners[0], c => runtime.loadRuntime(c, owners[0], id, 'attempt')), null);
});

test('populated synthetic connection runtime and running/review jobs round trip', async () => {
  const id = randomUUID(), data = richRuntime();
  let version = await run(owners[0], c => runtime.storeRuntime(c, owners[0], id, 'connection', 0, data));
  assert.deepEqual((await run(owners[0], c => runtime.loadRuntime(c, owners[0], id, 'connection'))).data, data);
  data.job = { ...data.job, state: 'running', leaseToken: randomUUID(), leaseUntil: '2026-12-01T12:02:00.000Z', attempts: 1 };
  version = await run(owners[0], c => runtime.storeRuntime(c, owners[0], id, 'connection', version, data));
  data.job = { ...data.job, state: 'review', error: 'BANK_DATA_REVIEW_REQUIRED' };
  await run(owners[0], c => runtime.storeRuntime(c, owners[0], id, 'connection', version, data));
  assert.deepEqual((await run(owners[0], c => runtime.loadRuntime(c, owners[0], id, 'connection'))).data, data);
});

const invalidConnectionMutations = [
  ['unknown connection properties', r => { r.extra = true; }],
  ['unknown nested account properties', r => { r.accounts[0].extra = true; }],
  ['unknown job state', r => { r.job.state = 'done'; }],
  ['running job missing lease', r => { r.job.state = 'running'; }],
  ['queued job with lease', r => { r.job.leaseToken = randomUUID(); }],
  ['negative retry count', r => { r.job.attempts = -1; }],
  ['invalid job generation', r => { r.job.generation = 0; }],
  ['invalid job error', r => { r.job.error = 'arbitrary sensitive error text'; }],
  ['fractional minor amount', r => { r.sources[0].last.signedMinor = '12.34'; }],
  ['noncanonical minor amount', r => { r.sources[0].last.signedMinor = '-0'; }],
  ['out of bounds balance', r => { r.accounts[0].balance.signedMinor = '100000001'; }],
  ['invalid transaction date', r => { r.sources[0].last.date = '2026-02-30'; }],
  ['invalid observed timestamp', r => { r.accounts[0].balance.observedAt = '2026-02-30T12:00:00.000Z'; }],
  ['source account identity mismatch', r => { r.sources[0].last.providerAccountId = 'other-account'; }],
  ['source transaction identity mismatch', r => { r.sources[0].last.providerTransactionId = 'other-transaction'; }],
  ['mapping unknown account', r => { r.mappings[0].providerAccountId = 'unknown-account'; }],
  ['duplicate external account id', r => { r.accounts.push(structuredClone(r.accounts[0])); }],
  ['duplicate external source id', r => { r.sources.push(structuredClone(r.sources[0])); }],
  ['duplicate mapping external id', r => { r.mappings.push({ ...r.mappings[0], accountId: randomUUID() }); }],
];
for (const [name, mutate] of invalidConnectionMutations) test(`runtime rejects ${name} without replacing prior data`, async () => {
  const id = randomUUID(), data = richRuntime();
  await run(owners[0], c => runtime.storeRuntime(c, owners[0], id, 'connection', 0, data));
  const invalid = structuredClone(data); mutate(invalid);
  await assert.rejects(run(owners[0], c => runtime.storeRuntime(c, owners[0], id, 'connection', 1, invalid)));
  assert.deepEqual(await run(owners[0], c => runtime.loadRuntime(c, owners[0], id, 'connection')), { version: 1, data });
});

test('schema validation also rejects authenticated malformed persisted runtime on load', async () => {
  const id = randomUUID(), malformed = richRuntime();
  malformed.sources[0].last.date = '2026-02-30';
  const payload = crypto.seal(malformed, `veloquid:bank-runtime:v1:${owners[0]}:${id}:connection:1`);
  await admin.query("INSERT INTO bank_runtime(user_id,id,kind,payload,version) VALUES($1,$2,'connection',$3,1)", [owners[0], id, payload]);
  await assert.rejects(run(owners[0], c => runtime.loadRuntime(c, owners[0], id, 'connection')));
});
