import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { loadTs } from './helpers/load-ts.mjs';
assert.ok(process.env.VERIFY_ADMIN_URL, 'Disposable verification database required');
const admin = new pg.Pool({ connectionString: process.env.VERIFY_ADMIN_URL });
const db = loadTs('lib/server/db.ts');
const overrides = { 'lib/server/db.ts': db };
const planner = loadTs('lib/server/planner.ts', overrides);
const accounts = loadTs('lib/server/account-commands.ts', overrides);
const tags = loadTs('lib/server/tags.ts', overrides);
const budgets = loadTs('lib/server/budgets.ts', overrides);
const ledger = loadTs('lib/server/ledger-storage.ts', overrides);
after(async () => { await Promise.all([admin.end(), db.financeDb().end()]); });
async function fixture() {
 const owner = randomUUID();
 await admin.query('INSERT INTO app_users(id,username,password_hash) VALUES($1,$2,$3)', [owner, `planner-verify-${randomUUID()}`, 'unused-test-hash']);
 const result = await accounts.accountCommand(owner, randomUUID(), { action: 'accounts.create', accounts: [{ name: 'Synthetic current', provider: 'Manual', kind: 'current', balance: '100.00', included: true }] });
 return { owner, account: result.ids[0] };
}
function details(account, changes = {}) { return { name: 'Synthetic prediction', amount: '-12.34', date: '2026-01-01', account, frequency: 'Daily', interval: 1, count: 3, weekdays: [], end: '', ...changes }; }
async function create(f, changes = {}) {
 const current = await planner.readPlanner(f.owner);
 await planner.plannerCommand(f.owner, randomUUID(), { action: 'prediction.create', version: current.version, details: details(f.account, changes) });
 return planner.readPlanner(f.owner);
}
const dates = result => result.events.map(e => e.date);
for (const [name, changes, expected] of [
 ['monthly clamps from original month end', { date: '2024-01-31', frequency: 'Monthly', count: 4 }, ['2024-01-31','2024-02-29','2024-03-31','2024-04-30']],
 ['yearly leap day clamps and returns', { date: '2024-02-29', frequency: 'Yearly', count: 5 }, ['2024-02-29','2025-02-28','2026-02-28','2027-02-28','2028-02-29']],
 ['daily interval crosses leap day', { date: '2024-02-27', interval: 2 }, ['2024-02-27','2024-02-29','2024-03-02']],
 ['weekly weekdays apply interval in start anchored weeks', { date: '2026-01-05', frequency: 'Weekly', interval: 2, count: 4, weekdays: [5,1] }, ['2026-01-05','2026-01-09','2026-01-19','2026-01-23']],
 ['weekly empty weekday uses start day', { date: '2026-01-06', frequency: 'Weekly', interval: 2 }, ['2026-01-06','2026-01-20','2026-02-03']],
 ['end date is inclusive', { date: '2026-01-01', count: 5, end: '2026-01-03' }, ['2026-01-01','2026-01-02','2026-01-03']],
 ['one off ignores requested count', { frequency: 'One-off', count: 24 }, ['2026-01-01']],
]) test(name, async () => {
 const f = await fixture(), result = await create(f, changes);
 assert.deepEqual(dates(result), expected);
 assert.ok(result.events.every(e => e.amountMinor === '-1234' && e.account === f.account));
});

test('planner rejects invalid recurrence bounds without writing', async () => {
 const f = await fixture();
 for (const changes of [{ interval: 0 },{ interval: 13 },{ count: 0 },{ count: 25 },{ weekdays: [1,1] },{ weekdays: [7] },{ date: '2026-02-30' },{ date: '1899-12-31' },{ end: '2025-12-31' },{ amount: '0' },{ amount: '1000000.01' },{ account: randomUUID() }]) {
  await assert.rejects(create(f, changes));
  assert.equal((await planner.readPlanner(f.owner)).events.length, 0);
 }
});

test('year 9999 recurrence and scoped shift overflow roll back', async () => {
 const f = await fixture();
 await assert.rejects(create(f, { date: '9999-12-31', frequency: 'Monthly', count: 2 }));
 let state = await create(f, { date: '9999-12-29', count: 2 });
 await assert.rejects(planner.plannerCommand(f.owner, randomUUID(), { action: 'prediction.update', version: state.version, id: state.events[0].id, scope: 'all', details: { name: 'Overflow', amount: '1', date: '9999-12-31', account: f.account } }));
 assert.deepEqual(await planner.readPlanner(f.owner), state);
});

test('following and all edits shift dates and amounts while preserving paid markers', async () => {
 const f = await fixture(); let state = await create(f, { count: 4 });
 const ids = state.events.map(e => e.id);
 await planner.plannerCommand(f.owner, randomUUID(), { action: 'prediction.paid', version: state.version, id: ids[2], paid: true });
 state = await planner.readPlanner(f.owner);
 await planner.plannerCommand(f.owner, randomUUID(), { action: 'prediction.update', version: state.version, id: ids[1], scope: 'following', details: { name: 'Following', amount: '-0.01', date: '2026-01-04', account: f.account } });
 state = await planner.readPlanner(f.owner);
 assert.deepEqual(dates(state), ['2026-01-01','2026-01-04','2026-01-05','2026-01-06']);
 assert.deepEqual(state.events.map(e => e.amountMinor), ['-1234','-1','-1','-1']);
 assert.equal(state.events[2].paid, true);
 await planner.plannerCommand(f.owner, randomUUID(), { action: 'prediction.update', version: state.version, id: ids[2], scope: 'all', details: { name: 'All', amount: '2.01', date: '2026-01-06', account: f.account } });
 state = await planner.readPlanner(f.owner);
 assert.deepEqual(dates(state), ['2026-01-02','2026-01-05','2026-01-06','2026-01-07']);
 assert.ok(state.events.every(e => e.amountMinor === '201'));
 assert.equal(state.events[2].paid, true);
 await planner.plannerCommand(f.owner, randomUUID(), { action: 'prediction.remove', version: state.version, id: ids[1], scope: 'following' });
 assert.deepEqual(dates(await planner.readPlanner(f.owner)), ['2026-01-02']);
});

test('account deletion retains orphan predictions and invalidates old planner version', async () => {
 const f = await fixture(), before = await create(f);
 await accounts.accountCommand(f.owner, randomUUID(), { action: 'account.remove', id: f.account, version: 1 });
 const state = await planner.readPlanner(f.owner);
 assert.equal(state.events.length, 3);
 assert.ok(state.events.every(e => e.account === null));
 assert.deepEqual(state.selectedAccounts, []);
 assert.equal(state.version, before.version + 1);
 await assert.rejects(planner.plannerCommand(f.owner, randomUUID(), { action: 'prediction.paid', version: before.version, id: before.events[0].id, paid: true }), { status: 409 });
});

const tag = (name, parent = '') => ({ id: randomUUID(), name, parent, color: '#123abc', icon: 'home.svg' });
test('tag parent cycles and missing parents reject atomically', async () => {
 const f = await fixture();
 for (const list of [[tag('A','A')],[tag('A','B'),tag('B','A')],[tag('A','B'),tag('B','C'),tag('C','A')],[tag('A','missing')]]) {
  await assert.rejects(tags.saveTags(f.owner, randomUUID(), { version: 0, detailed: true, tags: list }), { status: 400 });
  assert.equal((await tags.readTags(f.owner)).version, 0);
 }
});

test('tag rename with child parent update preserves budget and ledger identities; deletion cascades', async () => {
 const f = await fixture(), parent = tag('Parent'), child = tag('Child','Parent');
 await tags.saveTags(f.owner, randomUUID(), { version: 0, detailed: true, tags: [parent,child] });
 await budgets.saveBudgets(f.owner, randomUUID(), { version: 0, duration: 'Monthly', start: '2026-12-01', budgets: [{ id: randomUUID(), name: 'Synthetic budget', limit: '0.01', tagIds: [parent.id,child.id], color: '#123abc' }] });
 await db.forOwner(f.owner, c => ledger.storeLedger(c, f.owner, 0, [{ id: randomUUID(), name: 'Synthetic spend', date: '2026-12-01', amountMinor: '-1', account: f.account, tagId: parent.id, notes: '', affectsBalance: false }]));
 await assert.rejects(tags.saveTags(f.owner, randomUUID(), { version: 1, detailed: true, tags: [{ ...parent,name: 'Renamed' },child] }), { status: 400 });
 await tags.saveTags(f.owner, randomUUID(), { version: 1, detailed: true, tags: [{ ...parent,name: 'Renamed' },{ ...child,parent: 'Renamed' }] });
 assert.deepEqual((await budgets.readBudgets(f.owner)).budgets[0].tagIds, [parent.id,child.id]);
 assert.equal((await db.forOwner(f.owner,c=>ledger.loadLedger(c,f.owner))).transactions[0].tagId,parent.id);
 await tags.saveTags(f.owner, randomUUID(), { version: 2, detailed: true, tags: [{ ...child,parent: '' }] });
 assert.deepEqual((await budgets.readBudgets(f.owner)).budgets[0].tagIds, [child.id]);
 assert.equal((await db.forOwner(f.owner,c=>ledger.loadLedger(c,f.owner))).transactions[0].tagId,'uncategorised');
});

test('budget fallback uses frozen current UTC month; valid stored dates survive clock changes', async t => {
 const f = await fixture();
 t.mock.timers.enable({ apis: ['Date'], now: new Date('2024-02-29T23:59:59.000Z') });
 assert.equal((await budgets.readBudgets(f.owner)).start,'2024-02-01');
 t.mock.timers.setTime(new Date('2024-03-01T00:00:00.000Z').getTime());
 assert.equal((await budgets.readBudgets(f.owner)).start,'2024-03-01');
 await budgets.saveBudgets(f.owner, randomUUID(), { version: 0, budgets: [], duration: 'Monthly', start: '2024-02-29' });
 assert.equal((await budgets.readBudgets(f.owner)).start,'2024-02-29');
 for (const start of ['2025-02-29','1899-12-31','9999-01-01'])
  await assert.rejects(budgets.saveBudgets(f.owner, randomUUID(), { version: 1, budgets: [], duration: 'Monthly', start }), { status: 400 });
});
