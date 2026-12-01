import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify, sign, createHash } from 'node:crypto';
import { loadTs } from './helpers/load-ts.mjs';
const helpers = loadTs('lib/server/banking/transport.ts');
const signal = () => new AbortController().signal;
const start = { ownerId: 'synthetic-owner', attemptId: 'synthetic-attempt', state: 'synthetic-state', redirectUrl: 'https://synthetic.example/callback', environment: 'sandbox' };
const plaidSecret = { provider: 'plaid', accessToken: 'synthetic-access', itemId: 'synthetic-item' };
const enableSecret = { provider: 'enable-banking', sessionId: 'synthetic-session' };
const args = secret => ({ ownerId: start.ownerId, environment: 'sandbox', secret, signal: signal(), cursor: null, from: '2026-11-01', to: '2026-11-30', maxRecords: 10 });
function harness(file, factory, config, responder) {
  const calls = [];
  const module = loadTs(`lib/server/banking/${file}.ts`, { 'lib/server/banking/transport.ts': { ...helpers, async providerRequest(url, init) {
    const call = { url, init, body: init.body ? JSON.parse(init.body) : undefined }; calls.push(call);
    return responder(call, calls.length);
  } } });
  return { adapter: module[factory](config), calls };
}
const plaid = responder => harness('plaid', 'createPlaidAdapter', { clientId: 'synthetic-client', secret: 'synthetic-secret', environment: 'sandbox' }, responder);
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const enable = responder => harness('enable-banking', 'createEnableBankingAdapter', { applicationId: 'synthetic-app', privateKey: rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }), environment: 'sandbox', aspsp: { name: 'Synthetic Bank', country: 'GB' }, authorizationHosts: ['auth.synthetic.example'] }, responder);
const plaidRow = (id, amount = 12.34) => ({ account_id: 'account', transaction_id: id, pending: false, iso_currency_code: 'GBP', amount, date: '2026-11-01', name: 'Synthetic' });
const page = (added, cursor, more = false) => ({ added, modified: [], removed: [], next_cursor: cursor, has_more: more });
const enableRow = (changes = {}) => ({ status: 'BOOK', transaction_amount: { currency: 'GBP', amount: '12.34' }, credit_debit_indicator: 'DBIT', booking_date: '2026-11-01', entry_reference: 'stable-entry', transaction_id: 'mutable-locator', remittance_information: ['Synthetic'], ...changes });

test('Plaid Hosted Link binds completion redirect to state and attempt', async () => {
  const { adapter, calls } = plaid(() => ({ hosted_link_url: 'https://secure.plaid.com/hl/synthetic', link_token: 'synthetic-link' }));
  const result = await adapter.start(start, signal());
  assert.equal(result.linkToken, 'synthetic-link');
  const completion = new URL(calls[0].body.hosted_link.completion_redirect_uri);
  assert.equal(completion.searchParams.get('state'), start.state); assert.equal(completion.searchParams.get('attempt'), start.attemptId);
  assert.equal(calls[0].body.redirect_uri, start.redirectUrl);
  const bad = plaid(() => ({ hosted_link_url: 'https://secure.plaid.com.attacker.example/hl/x', link_token: 'x' }));
  await assert.rejects(bad.adapter.start(start, signal()), error => error.code === 'invalid_hosted_link');
});
test('Plaid finish verifies handshake and rejects wrong/ambiguous tokens before exchange', async () => {
  for (const mode of ['wrong', 'ambiguous', 'handshake']) {
    const { adapter, calls } = plaid(() => ({ link_token: mode === 'handshake' ? 'wrong' : 'link', link_sessions: [{ results: { item_add_results: [{ public_token: 'token' }, ...(mode === 'ambiguous' ? [{ public_token: 'other' }] : [])] } }] }));
    await assert.rejects(adapter.finish({ provider: 'plaid', publicToken: mode === 'wrong' ? 'wrong' : 'token' }, { ...start, handshake: { provider: 'plaid', linkToken: 'link' } }, signal()));
    assert.deepEqual(calls.map(c => c.url.pathname), ['/link/token/get']);
  }
  const good = plaid(call => call.url.pathname === '/link/token/get' ? { link_token: 'link', link_sessions: [{ results: { item_add_results: [{ public_token: 'token' }] } }] } : { access_token: 'access', item_id: 'item' });
  assert.deepEqual(await good.adapter.finish({ provider: 'plaid', publicToken: '' }, { ...start, handshake: { provider: 'plaid', linkToken: 'link' } }, signal()), { provider: 'plaid', accessToken: 'access', itemId: 'item' });
  assert.equal(good.calls[1].body.public_token, 'token');
});
test('Plaid maps signed current/debt balances and expenses/income, then revokes', async () => {
  const { adapter, calls } = plaid(call => call.url.pathname === '/accounts/get' ? { accounts: [
    { account_id: 'cash', name: 'Cash', type: 'depository', subtype: 'checking', balances: { iso_currency_code: 'GBP', current: -12.34, available: 900 } },
    { account_id: 'credit', name: 'Credit', type: 'credit', subtype: 'credit card', balances: { iso_currency_code: 'GBP', current: 123.45, available: 900 } },
    { account_id: 'unknown', name: 'Unknown', type: 'other', balances: { iso_currency_code: 'GBP', current: 100 } },
  ] } : call.url.pathname === '/transactions/sync' ? page([plaidRow('expense'), plaidRow('income', -5)], 'done') : {});
  const accounts = await adapter.accounts(args(plaidSecret));
  assert.equal(accounts[0].balance.signedMinor, '-1234'); assert.equal(accounts[1].balance.signedMinor, '-12345'); assert.equal(accounts[2].balance, undefined);
  const batch = await adapter.sync(args(plaidSecret)); assert.deepEqual(batch.added.map(t => t.signedMinor), ['-1234', '500']);
  await adapter.revoke(args(plaidSecret)); assert.equal(calls.at(-1).url.pathname, '/item/remove');
});
test('Plaid pagination mutation restarts original cursor and discards stale pages', async () => {
  const { adapter, calls } = plaid((call, n) => {
    if (n === 1) return page([plaidRow('stale')], 'page-two', true);
    if (n === 2) throw new helpers.ProviderError('TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION');
    return n === 3 ? page([plaidRow('fresh-one')], 'fresh-two', true) : page([plaidRow('fresh-two')], 'done');
  });
  const result = await adapter.sync({ ...args(plaidSecret), cursor: 'original' });
  assert.deepEqual(calls.map(c => c.body.cursor), ['original', 'page-two', 'original', 'fresh-two']);
  assert.deepEqual(result.added.map(t => t.providerTransactionId), ['fresh-one', 'fresh-two']); assert.equal(result.complete, true); assert.equal(result.nextCursor, 'done');
  const limited = plaid((_, n) => page([plaidRow(String(n))], `cursor-${n}`, n === 1));
  await assert.rejects(limited.adapter.sync({ ...args(plaidSecret), maxRecords: 1 }), error => error.code === 'sync_record_limit_exceeded');
});
test('Enable Banking signs verifiable RS256 JWTs and enforces authorization allowlist', async () => {
  const { adapter, calls } = enable(() => ({ url: 'https://auth.synthetic.example/login' }));
  await adapter.start(start, signal());
  const token = calls[0].init.headers.Authorization.slice(7), parts = token.split('.');
  const header = JSON.parse(Buffer.from(parts[0], 'base64url')), claims = JSON.parse(Buffer.from(parts[1], 'base64url'));
  assert.deepEqual(header, { typ: 'JWT', alg: 'RS256', kid: 'synthetic-app' });
  assert.equal(claims.iss, 'enablebanking.com'); assert.equal(claims.aud, 'api.enablebanking.com'); assert.equal(claims.exp - claims.iat, 300);
  assert.ok(Math.abs(Date.now() / 1000 - claims.iat) < 5);
  assert.ok(verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), rsa.publicKey, Buffer.from(parts[2], 'base64url')));
  assert.equal(calls[0].body.state, start.state); assert.equal(calls[0].body.redirect_url, start.redirectUrl);
  for (const url of ['https://attacker.example/login', 'http://auth.synthetic.example/login', 'https://user:pass@auth.synthetic.example/login', 'https://auth.synthetic.example:444/login']) {
    await assert.rejects(enable(() => ({ url })).adapter.start(start, signal()), error => error.code === 'invalid_authorization_url');
  }
});
test('Enable Banking maps CACC/SVGS conservatively and does not infer CARD debt balances', async () => {
  const { adapter, calls } = enable(call => {
    const path = call.url.pathname;
    if (path.startsWith('/sessions/')) return { accounts: ['cash', 'saving', 'card'] };
    if (path.endsWith('/details')) return { cash_account_type: path.includes('/cash/') ? 'CACC' : path.includes('/saving/') ? 'SVGS' : 'CARD', currency: 'GBP', name: 'Synthetic' };
    return { balances: [{ balance_type: 'ITAV', balance_amount: { currency: 'GBP', amount: '999' } }, { balance_type: 'CLBD', balance_amount: { currency: 'GBP', amount: '-12.34' } }] };
  });
  const accounts = await adapter.accounts(args(enableSecret));
  assert.deepEqual(accounts.map(a => a.kind), ['current', 'savings', 'unknown']);
  assert.equal(accounts[0].balance.type, 'current'); assert.equal(accounts[0].balance.signedMinor, '-1234'); assert.equal(accounts[2].balance, undefined);
  assert.equal(calls.some(c => c.url.pathname === '/accounts/card/balances'), false);
});
test('Enable Banking continuation pages use entry_reference, expose incomplete caps, and revoke session', async () => {
  const { adapter, calls } = enable(call => {
    if (call.init.method === 'DELETE') return {};
    if (call.url.pathname.startsWith('/sessions/')) return { accounts: ['account'] };
    return call.url.searchParams.has('continuation_key') ? { transactions: [enableRow({ entry_reference: undefined, transaction_id: 'locator-only', credit_debit_indicator: 'CRDT' })] } : { transactions: [enableRow()], continuation_key: 'page-token' };
  });
  const result = await adapter.sync(args(enableSecret));
  assert.equal(result.complete, true); assert.equal(result.nextCursor, null);
  assert.deepEqual(result.added.map(t => t.providerTransactionId), ['stable-entry', null]); assert.deepEqual(result.added.map(t => t.signedMinor), ['-1234', '1234']);
  assert.equal(calls[2].url.searchParams.get('continuation_key'), 'page-token');
  const limited = await adapter.sync({ ...args(enableSecret), maxRecords: 1 }); assert.equal(limited.complete, false); assert.equal(limited.added.length, 1); assert.equal(limited.nextCursor, null);
  await assert.rejects(adapter.sync({ ...args(enableSecret), cursor: 'page-token' }), error => error.code === 'unsupported_cursor');
  await adapter.revoke(args(enableSecret)); assert.equal(calls.at(-1).init.method, 'DELETE');
});
test('Plaid webhook verifies synthetic EC signatures/body hash and rejects tampering, algorithm and expiry', async () => {
  const ec = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = { ...ec.publicKey.export({ format: 'jwk' }), kid: 'synthetic-key', alg: 'ES256', expired_at: null };
  let responseKey = jwk, requests = 0;
  const { verifyPlaidWebhook } = loadTs('lib/server/banking/plaid-webhook.ts', { 'lib/server/banking/transport.ts': { ...helpers, async providerRequest(url, init) {
    requests++; assert.equal(url.pathname, '/webhook_verification_key/get'); assert.equal(JSON.parse(init.body).key_id, jwk.kid); return { key: responseKey };
  } } });
  const body = Buffer.from('{"synthetic":true}'), now = Math.floor(Date.now() / 1000);
  const jwt = (header = {}, payload = {}) => {
    const encode = v => Buffer.from(JSON.stringify(v)).toString('base64url');
    const unsigned = encode({ alg: 'ES256', kid: jwk.kid, ...header }) + '.' + encode({ iat: now, request_body_sha256: createHash('sha256').update(body).digest('hex'), ...payload });
    return unsigned + '.' + sign('sha256', Buffer.from(unsigned), { key: ec.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  };
  const input = token => ({ token, body, clientId: 'synthetic-client', secret: 'synthetic-secret', environment: 'sandbox', signal: signal() });
  await verifyPlaidWebhook(input(jwt())); assert.equal(requests, 1);
  await assert.rejects(verifyPlaidWebhook({ ...input(jwt()), body: Buffer.from('tampered') }), error => error.code === 'INVALID_WEBHOOK');
  const valid = jwt().split('.'); const bytes = Buffer.from(valid[2], 'base64url'); bytes[0] ^= 1; valid[2] = bytes.toString('base64url');
  await assert.rejects(verifyPlaidWebhook(input(valid.join('.'))));
  for (const token of [jwt({ alg: 'HS256' }), jwt({}, { iat: now - 601 }), jwt({}, { iat: now + 601 })]) await assert.rejects(verifyPlaidWebhook(input(token)), error => error.code === 'INVALID_WEBHOOK');
  responseKey = { ...jwk, expired_at: now - 1 }; await assert.rejects(verifyPlaidWebhook(input(jwt())), error => error.code === 'INVALID_WEBHOOK');
});
