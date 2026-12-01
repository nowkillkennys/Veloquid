import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../ui/detail-navigation.js', import.meta.url), 'utf8').catch(() => '');
const a = '11111111-1111-4111-8111-111111111111', b = '22222222-2222-4222-8222-222222222222';
async function fixture(url) {
  let current = new URL(url, 'http://local/app'); const listeners = {};
  const context = vm.createContext({ URL, location: { get href() { return current.href; }, get hash() { return current.hash; } },
    history: { state: null, replaceState(state, _, value) { this.state = state; current = new URL(value, current); } },
    selectedAccountId: 'current', transactionId: '', budgetIndex: 0, budgets: [], page: current.hash.slice(1),
    render() {}, document: { addEventListener(type, fn) { listeners['document:' + type] = fn; } },
    addEventListener(type, fn) { listeners[type] = fn; },
  });
  context.window = context;
  context.veloquidUiMount = async () => { context.budgets = [{ id: b }, { id: a }]; context.render(); };
  vm.runInContext(source, context); await context.veloquidUiMount({});
  return { c: context, url: () => current, emit(type, value) { if (value) current = new URL(value, current); listeners[type]?.({}); }, navigate(value, type = 'hashchange') { current = new URL(value, current); context.page = current.hash.slice(1); listeners[type]?.({}); context.render(); },
    click(dataset) { const event = { target: { closest: () => ({ dataset }) } }; listeners.click?.(event); listeners['document:click']?.(event); },
    legacyClick(dataset, handler) {
      const event = { target: { closest: () => ({ dataset }) } };
      listeners.click?.(event); // Window capture precedes every document listener.
      handler(); // Existing document capture listener was registered first.
      listeners['document:click']?.(event);
    } };
}
for (const [route, parameter, global] of [['accountdetail','account','selectedAccountId'],['transactiondetail','transaction','transactionId']]) {
  test(`${route}: startup restores UUID before mount render`, async () => { const f = await fixture(`?view=desktop&${parameter}=${a}#${route}`); assert.equal(f.c[global], a); });
  test(`${route}: new selection replaces stale URL and leaves view intact`, async () => { const f = await fixture(`?view=desktop&${parameter}=${a}#${route}`); f.c[global] = b; f.c.render(); assert.equal(f.url().searchParams.get(parameter), b); assert.equal(f.url().searchParams.get('view'), 'desktop'); });
  test(`${route}: back restores prior identifier`, async () => { const f = await fixture(`?${parameter}=${a}#${route}`); f.c[global] = b; f.c.render(); f.navigate(`?${parameter}=${a}#${route}`, 'popstate'); assert.equal(f.c[global], a); });
}
test('budget resolves UUID after hydration and survives reorder', async () => { const f = await fixture(`?budget=${a}#budgetdetail`); assert.equal(f.c.budgetIndex, 1); f.c.budgets.reverse(); f.c.render(); assert.equal(f.c.budgetIndex, 0); });
test('unknown and absent budget IDs never select first budget', async () => { for (const query of ['', `?budget=missing`]) { const f = await fixture(`${query}#budgetdetail`); assert.equal(f.c.budgetIndex, -1); } });
test('leaving detail cleans all detail parameters', async () => { const f = await fixture(`?view=phone&account=${a}&budget=${b}#accountdetail`); f.navigate('#accounts'); assert.equal(f.url().search, '?view=phone'); });
test('clicking previously selected account after leaving detail still selects it', async () => { const f = await fixture(`?account=${a}#accountdetail`); f.navigate('#accounts'); f.click({ accountDetails: a }); f.c.selectedAccountId = a; f.navigate('#accountdetail'); assert.equal(f.c.selectedAccountId, a); assert.equal(f.url().searchParams.get('account'), a); });
test('hash navigation with no selection does not reuse unrelated account', async () => { const f = await fixture(`?account=${a}#accountdetail`); f.navigate('#accounts'); f.navigate('#accountdetail'); assert.equal(f.c.selectedAccountId, ''); });

test('native fragment popstate preserves fresh click selection', async () => { const f = await fixture('#accounts'); f.click({ accountDetails: a }); f.c.selectedAccountId = a; f.navigate('#accountdetail', 'popstate'); assert.equal(f.c.selectedAccountId, a); assert.equal(f.url().searchParams.get('account'), a); });
test('synchronous render before queued hashchange preserves new record', async () => { const f = await fixture(`?account=${a}#accountdetail`); f.c.selectedAccountId = b; f.c.render(); f.navigate(f.url().href); assert.equal(f.c.selectedAccountId, b); });
test('changing budget selection writes UUID instead of positional index', async () => { const f = await fixture(`?budget=${a}#budgetdetail`); f.c.budgetIndex = 0; f.c.render(); assert.equal(f.url().searchParams.get('budget'), b); });

test('normal fragment popstate leaves form rendering to legacy hashchange', async () => {
  const f = await fixture('#banktype'); let renders = 0, enteredName = 'Browser synthetic';
  const original = f.c.render; f.c.render = () => { renders++; enteredName = 'Manual Credit card'; original(); };
  f.emit('popstate', '#bankmanual');
  assert.equal(renders, 0); assert.equal(enteredName, 'Browser synthetic');
  f.emit('hashchange'); f.c.render(); assert.equal(renders, 1);
  enteredName = 'Browser synthetic'; f.emit('popstate');
  assert.equal(renders, 1); assert.equal(enteredName, 'Browser synthetic');
});
test('same-fragment detail traversal renders restored selection once', async () => {
  const f = await fixture(`?account=${a}#accountdetail`); let renders = 0;
  const original = f.c.render; f.c.render = () => { renders++; original(); };
  f.emit('popstate', `?account=${b}#accountdetail`);
  assert.equal(renders, 1); assert.equal(f.c.selectedAccountId, b);
});
test('Back to detail without hashchange renders restored route', async () => {
  const f = await fixture('#transactions'); let renders = 0;
  const original = f.c.render;
  f.c.render = () => { renders++; f.c.page = f.url().hash.slice(1); original(); };
  f.emit('popstate', `?transaction=${a}#transactiondetail`);
  assert.equal(f.c.transactionId, a); assert.equal(f.c.page, 'transactiondetail'); assert.equal(renders, 1);
});

test('window capture remembers budget zero before earlier document handler navigates', async () => {
  const f = await fixture('#budgets');
  f.c.budgets = [{ id: a }]; f.c.budgetIndex = 0;
  f.legacyClick({ budgetDetail: '0' }, () => { f.c.budgetIndex = 0; f.emit('popstate', '#budgetdetail'); });
  assert.equal(f.c.budgetIndex, 0); assert.equal(f.url().searchParams.get('budget'), a);
});
test('window capture preserves unchanged account before legacy synchronous navigation', async () => {
  const f = await fixture(`?account=${a}#accountdetail`); f.navigate('#accounts');
  f.legacyClick({ accountDetails: a }, () => { f.c.selectedAccountId = a; f.emit('popstate', '#accountdetail'); });
  assert.equal(f.c.selectedAccountId, a); assert.equal(f.url().searchParams.get('account'), a);
});
