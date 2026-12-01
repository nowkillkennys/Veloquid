import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { loadTs } from './helpers/load-ts.mjs';

// Only synthetic keys exist in this process; no dotenv/configuration/DB is read.
process.env.VELOQUID_DATA_KEY = randomBytes(32).toString('base64');
process.env.VELOQUID_COMMAND_KEY = randomBytes(32).toString('hex');
const encryption = loadTs('lib/server/encryption.ts');
const lifecycle = loadTs('lib/server/banking/lifecycle.ts');
const { reconcile } = loadTs('lib/server/banking/reconcile.ts');
const transport = loadTs('lib/server/banking/transport.ts');
const at = '2026-11-01T12:00:00.000Z';
const connection = () => ({ id: randomUUID(), ownerId: randomUUID(), provider: 'plaid', environment: 'sandbox', state: 'awaiting_mapping', generation: 1, institutionLabel: 'Synthetic bank', secret: { provider: 'plaid', accessToken: 'synthetic-secret', itemId: 'synthetic-item' }, consentExpiresAt: null, lastSuccessfulSyncAt: null, createdAt: at, updatedAt: at });
const tx = (changes = {}) => ({ providerAccountId: 'external-account', providerTransactionId: 'external-tx', currency: 'GBP', signedMinor: '-1234', status: 'booked', date: '2026-11-01', description: 'Synthetic purchase', ...changes });
const batch = (added = [], modified = [], removed = []) => ({ added, modified, removed, complete: true, nextCursor: 'synthetic-cursor' });
const input = (changes = {}) => ({ transactions: [], sources: [], mappings: [{ providerAccountId: 'external-account', accountId: 'local-account' }], accountIds: ['local-account'], batch: batch(), ...changes });
const review = (fn) => assert.throws(fn, /BANK_TRANSACTION_REVIEW_REQUIRED/);

test('encryption round trips, uses fresh nonces, and binds owner/purpose/resource AAD', () => {
  const value = { token: 'synthetic' }, context = 'bank-secret:owner-a:resource-a';
  const first = encryption.seal(value, context), second = encryption.seal(value, context);
  assert.deepEqual(encryption.open(first, context), value);
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.data, second.data);
  for (const wrong of ['bank-secret:owner-b:resource-a', 'bank-secret:owner-a:resource-b', 'other:owner-a:resource-a']) assert.throws(() => encryption.open(first, wrong));
});
test('encryption rejects ciphertext/tag tampering, bad envelopes, and invalid keys', () => {
  const sealed = encryption.seal({ synthetic: true }, 'context');
  for (const field of ['data', 'tag', 'iv']) {
    const bytes = Buffer.from(sealed[field], 'base64'); bytes[0] ^= 1;
    assert.throws(() => encryption.open({ ...sealed, [field]: bytes.toString('base64') }, 'context'));
  }
  for (const changes of [{ v: 2 }, { kid: 'unknown' }, { iv: '' }, { tag: '' }]) assert.throws(() => encryption.open({ ...sealed, ...changes }, 'context'));
  const key = process.env.VELOQUID_DATA_KEY;
  try { process.env.VELOQUID_DATA_KEY = 'bad'; assert.throws(() => encryption.seal({}, 'context'), /key is invalid/); }
  finally { process.env.VELOQUID_DATA_KEY = key; }
});
test('lifecycle validates records without leaking secrets and redacts client views', () => {
  const c = connection();
  assert.deepEqual(lifecycle.validateConnection(c), c);
  const view = lifecycle.connectionView(c);
  for (const name of ['secret', 'ownerId', 'generation', 'createdAt', 'updatedAt']) assert.equal(Object.hasOwn(view, name), false);
  assert.equal(JSON.stringify(view).includes('synthetic-secret'), false);
  for (const changes of [{ extra: true }, { generation: 0 }, { generation: 1.5 }, { updatedAt: '2026-10-01T00:00:00.000Z' }, { institutionLabel: ' bank' }, { secret: { provider: 'enable-banking', sessionId: 'synthetic-secret' } }, { state: 'disconnected' }]) {
    assert.throws(() => lifecycle.validateConnection({ ...c, ...changes }), error => error instanceof lifecycle.BankingRecordError && !error.message.includes('synthetic-secret'));
  }
});
test('lifecycle permits ordered transitions, rejects skips/backdating, wipes disconnected secret', () => {
  let c = connection();
  assert.deepEqual(lifecycle.transitionConnection(c, c.state), c);
  assert.throws(() => lifecycle.transitionConnection(c, 'disconnected'));
  c = lifecycle.transitionConnection(c, 'connected', new Date(at));
  assert.equal(c.generation, 2);
  assert.throws(() => lifecycle.transitionConnection(c, 'reconnect_required', new Date('2026-10-01')));
  c = lifecycle.transitionConnection(c, 'reconnect_required', new Date(at));
  c = lifecycle.transitionConnection(c, 'awaiting_mapping', new Date(at));
  c = lifecycle.transitionConnection(c, 'disconnect_pending', new Date(at));
  c = lifecycle.transitionConnection(c, 'disconnected', new Date(at));
  assert.equal(c.secret, null); assert.equal(c.generation, 6);
  assert.throws(() => lifecycle.transitionConnection(c, 'connected'));
});
test('attempts use trusted redirect, random state digests, fixed expiry and strict schemas', () => {
  const key = 'VELOQUID_PLAID_REDIRECT_URI', prior = process.env[key];
  try {
    process.env[key] = 'https://synthetic.example/callback';
    const a = lifecycle.createAttempt(randomUUID(), 'plaid', 'sandbox');
    const b = lifecycle.createAttempt(a.attempt.ownerId, 'plaid', 'sandbox');
    assert.notEqual(a.state, b.state); assert.notEqual(a.attempt.stateDigest, b.attempt.stateDigest);
    assert.equal(a.attempt.stateDigest, encryption.fingerprint({ purpose: 'bank-state-v1', state: a.state }));
    assert.equal(Date.parse(a.attempt.expiresAt) - Date.parse(a.attempt.createdAt), 600000);
    for (const changes of [{ expiresAt: a.attempt.createdAt }, { stateDigest: a.state }, { extra: 1 }, { redirectUrl: 'https://synthetic.example/callback?secret=x' }, { redirectUrl: 'http://synthetic.example/callback' }]) assert.throws(() => lifecycle.validateAttempt({ ...a.attempt, ...changes }));
  } finally { if (prior === undefined) delete process.env[key]; else process.env[key] = prior; }
});
test('pending never posts; explicit pending to booked replacement posts history only once', () => {
  const pending = tx({ status: 'pending', providerTransactionId: 'pending-id' });
  const first = reconcile(input({ batch: batch([pending]) }));
  assert.equal(first.pending, 1); assert.equal(first.transactions.length, 0);
  const booked = tx({ pendingTransactionId: 'pending-id' });
  const second = reconcile(input({ ...first, batch: batch([booked]) }));
  assert.equal(second.pending, 0); assert.equal(second.transactions.length, 1);
  assert.equal(second.transactions[0].affectsBalance, false);
  assert.equal(second.sources.find(s => s.providerTransactionId === 'pending-id').status, 'removed');
  const replay = reconcile(input({ ...second, batch: batch([booked, booked]) }));
  assert.deepEqual(replay.transactions, second.transactions);
});
test('booked corrections preserve user names, notes and tags; removed rows archive metadata', () => {
  const original = tx(); const first = reconcile(input({ batch: batch([original]) }));
  first.transactions[0] = { ...first.transactions[0], name: 'My name', notes: 'Keep me', tagId: 'my-tag' };
  const modified = tx({ date: '2026-11-02', signedMinor: '-1500', description: 'Provider correction' });
  const second = reconcile(input({ ...first, batch: batch([], [modified]) }));
  assert.equal(second.transactions[0].name, 'My name'); assert.equal(second.transactions[0].notes, 'Keep me'); assert.equal(second.transactions[0].tagId, 'my-tag');
  assert.equal(second.transactions[0].amountMinor, '-1500'); assert.equal(second.transactions[0].date, '2026-11-02');
  const removed = reconcile(input({ ...second, batch: batch([], [], [{ providerAccountId: 'external-account', providerTransactionId: 'external-tx' }]) }));
  assert.equal(removed.transactions.length, 0); assert.equal(removed.sources[0].archived.notes, 'Keep me');
  assert.equal(reconcile(input({ ...removed, batch: batch([modified]) })).transactions.length, 0);
});
test('reconciliation rejects conflicting duplicates, invalid dates, manual duplicates and posting edits atomically', () => {
  const original = tx(); const first = reconcile(input({ batch: batch([original]) }));
  const snapshot = structuredClone(first);
  review(() => reconcile(input({ batch: batch([original, tx({ signedMinor: '-999' })]) })));
  review(() => reconcile(input({ batch: batch([tx({ date: '2026-02-30' })]) })));
  review(() => reconcile(input({ batch: batch([tx({ providerTransactionId: null })]) })));
  review(() => reconcile(input({ transactions: [{ ...first.transactions[0], id: 'manual', name: ' SYNTHETIC   PURCHASE ' }], batch: batch([original]) })));
  review(() => reconcile(input({ ...first, transactions: [{ ...first.transactions[0], amountMinor: '-1' }], batch: batch([], [tx({ signedMinor: '-2000' })]) })));
  assert.deepEqual(first, snapshot);
});
test('reconciliation preserves user deletion tombstones and enforces complete batches/capacity/mappings', () => {
  const original = tx(); const first = reconcile(input({ batch: batch([original]) }));
  assert.equal(reconcile(input({ ...first, transactions: [], batch: batch([original]) })).transactions.length, 0);
  review(() => reconcile(input({ ...first, transactions: [], batch: batch([tx({ signedMinor: '-2' })]) })));
  review(() => reconcile(input({ batch: { ...batch([original]), complete: false } })));
  review(() => reconcile(input({ maxRecords: 1, batch: batch([original, tx({ providerTransactionId: 'second' })]) })));
  review(() => reconcile(input({ mappings: [{ providerAccountId: 'external-account', accountId: 'missing' }] })));
  assert.equal(reconcile(input({ batch: batch([tx({ providerAccountId: 'unmapped' })]) })).transactions.length, 0);
});
test('decimal money parsing is exact and rejects rounding/exponent/unsafe forms', () => {
  for (const [value, expected] of [['0', '0'], ['-0.00', '0'], ['1.2', '120'], ['-12.34', '-1234'], [0.29, '29'], ['1000000.00', '100000000']]) assert.equal(transport.decimalMinor(value), expected);
  for (const value of ['1.001', '1e2', '+1', '01', ' 1', 'NaN', Infinity, NaN, '1000000.01', {}, null]) assert.throws(() => transport.decimalMinor(value), error => error.code === 'AMOUNT_REVIEW_REQUIRED');
});
test('transport shape/date limits and destinations reject before any network request', async () => {
  assert.equal(transport.isoDate('2024-02-29'), '2024-02-29');
  for (const date of ['2025-02-29', '1899-12-31', '2026-13-01']) assert.throws(() => transport.isoDate(date));
  assert.throws(() => transport.record([])); assert.throws(() => transport.list([1, 2], 1)); assert.throws(() => transport.string('bad\nvalue'));
  for (const url of ['http://sandbox.plaid.com/x', 'https://attacker.example/x', 'https://user:pass@sandbox.plaid.com/x', 'https://sandbox.plaid.com:444/x']) await assert.rejects(transport.providerRequest(new URL(url), {}, new AbortController().signal), error => error.code === 'INVALID_PROVIDER_DESTINATION');
});
test('release latch remains closed even when all environment confirmations are supplied', () => {
  const names = ['VELOQUID_BANKING_ENABLED', 'VELOQUID_BANKING_VERIFIED', 'VELOQUID_PLAID_ACCESS_CONFIRMED', 'VELOQUID_ENABLE_BANKING_ACCESS_CONFIRMED'];
  const previous = names.map(name => process.env[name]);
  try {
    for (const name of names) process.env[name] = 'true';
    const configuration = loadTs('lib/server/banking/configuration.ts');
    const providers = loadTs('lib/server/banking/providers.ts');
    assert.equal(configuration.BANKING_RELEASE_READY, false);
    assert.throws(() => configuration.requireBankingRelease(), error => error.status === 503);
    for (const provider of ['plaid', 'enable-banking']) for (const environment of ['sandbox', 'production']) assert.throws(() => configuration.configuredAdapter(provider, environment), error => error.status === 503);
    assert.ok(providers.bankingStatus().providers.every(provider => provider.enabled === false));
  } finally { names.forEach((name, i) => previous[i] === undefined ? delete process.env[name] : process.env[name] = previous[i]); }
});

function finishFixture(outcome) {
  const owner = randomUUID(), attemptId = randomUUID(), state = randomBytes(32).toString('base64url');
  const attempt = { version: 1, data: { id: attemptId, ownerId: owner, provider: 'plaid', environment: 'sandbox', status: 'pending', redirectUrl: 'https://synthetic.example/callback', expiresAt: new Date(Date.now() + 600000).toISOString(), stateDigest: encryption.fingerprint({ purpose: 'bank-state-v1', state }) } };
  let durable = { runtime: { version: 1, data: { phase: 'ready', start: { provider: 'plaid', linkToken: 'synthetic-handshake' }, connectionId: null } }, saved: null };
  let transaction = 0, revocations = 0, exchanges = 0;
  const events = [];
  const service = loadTs('lib/server/banking/service.ts', {
    'lib/server/db.ts': {
      async forOwner(requestOwner, callback) {
        assert.equal(requestOwner, owner);
        const number = ++transaction;
        if (number === 3 && outcome === 'resolution-unavailable') throw new Error('synthetic database unavailable');
        const client = { data: structuredClone(durable) };
        const result = await callback(client);
        // The second transaction is the returned-secret persistence boundary.
        if (number === 2 && outcome === 'rolled-back') {
          events.push('completion-rolled-back');
          throw new Error('synthetic transaction rollback');
        }
        durable = structuredClone(client.data);
        events.push(`committed:${durable.runtime.data.phase}`);
        if (number === 2) throw new Error('synthetic lost COMMIT acknowledgement');
        return result;
      },
    },
    'lib/server/banking/configuration.ts': {
      requireBankingRelease() {},
      configuredAdapter() {
        return {
          async finish(input, handshake) {
            exchanges++;
            assert.equal(input.publicToken, 'synthetic-public-token');
            assert.equal(handshake.state, state);
            return { provider: 'plaid', accessToken: 'synthetic-returned-secret', itemId: 'synthetic-item' };
          },
          async revoke(args) {
            revocations++;
            assert.equal(args.secret.accessToken, 'synthetic-returned-secret');
            // Cleanup is permitted only after the uncertain fence has committed.
            assert.equal(durable.runtime.data.phase, 'uncertain');
            events.push('revoked');
          },
        };
      },
    },
    'lib/server/banking/storage.ts': {
      async loadAttempt() { return structuredClone(attempt); },
      async completeAttempt(client, requestOwner, requestedAttempt, requestedState, saved) {
        assert.equal(requestOwner, owner); assert.equal(requestedAttempt, attemptId); assert.equal(requestedState, state);
        client.data.saved = { version: 1, data: structuredClone(saved) };
      },
      async loadConnection(client, requestOwner, id) {
        assert.equal(requestOwner, owner); assert.equal(client.data.saved.data.id, id);
        events.push('durable-connection-read');
        return structuredClone(client.data.saved);
      },
    },
    'lib/server/banking/runtime-storage.ts': {
      async bankLock() {},
      async loadRuntime(client, requestOwner, id, kind) {
        assert.equal(requestOwner, owner); assert.equal(id, attemptId); assert.equal(kind, 'attempt');
        return structuredClone(client.data.runtime);
      },
      async storeRuntime(client, requestOwner, id, kind, version, data) {
        assert.equal(requestOwner, owner);
        if (kind === 'attempt') {
          assert.equal(id, attemptId); assert.equal(version, client.data.runtime.version);
          client.data.runtime = { version: version + 1, data: structuredClone(data) };
        }
      },
    },
    // Unused service dependencies must never reach a live ledger or database.
    'lib/server/ledger-storage.ts': {},
    'lib/server/accounts.ts': {},
    'lib/server/balance-snapshots.ts': {},
  });
  return {
    finish: () => service.finishConnection(owner, attemptId, state, { provider: 'plaid', publicToken: 'synthetic-public-token' }),
    inspect: () => ({ durable, events, revocations, exchanges, transaction }),
  };
}

test('finish recovers durable completion after a lost COMMIT acknowledgement without revoking saved access', async () => {
  const fixture = finishFixture('committed');
  const result = await fixture.finish();
  const { durable, revocations, exchanges, events } = fixture.inspect();
  assert.deepEqual(result, { connectionId: durable.saved.data.id });
  assert.equal(durable.runtime.data.phase, 'finished');
  assert.equal(revocations, 0); assert.equal(exchanges, 1);
  assert.ok(events.includes('durable-connection-read'));
  assert.equal(JSON.stringify(result).includes('synthetic-returned-secret'), false);
});
test('finish leaves provider access intact when durable COMMIT outcome cannot be resolved', async () => {
  const fixture = finishFixture('resolution-unavailable');
  await assert.rejects(fixture.finish(), error => error.status === 409 && /not automatically revoked/.test(error.message));
  const { durable, revocations, exchanges } = fixture.inspect();
  assert.equal(durable.runtime.data.phase, 'finished'); assert.ok(durable.saved);
  assert.equal(revocations, 0); assert.equal(exchanges, 1);
});
test('finish fences a confirmed uncommitted exchange before compensating with remote revocation', async () => {
  const fixture = finishFixture('rolled-back');
  await assert.rejects(fixture.finish(), error => error.status === 409 && /Do not reuse its code/.test(error.message));
  const { durable, revocations, exchanges, events } = fixture.inspect();
  assert.equal(durable.saved, null); assert.equal(durable.runtime.data.phase, 'uncertain');
  assert.equal(revocations, 1); assert.equal(exchanges, 1);
  assert.ok(events.indexOf('committed:uncertain') < events.indexOf('revoked'));
});
