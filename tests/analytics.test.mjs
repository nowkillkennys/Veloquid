import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../ui/analytics-bridge.js', import.meta.url), 'utf8');
function analytics(changes = {}) {
  const instant = Date.parse('2026-03-15T12:00:00Z');
  class FrozenDate extends Date { constructor(...args) { super(...(args.length ? args : [instant])); } static now() { return instant; } }
  const names = ['monthTx', 'spend', 'filteredTransactions', 'pie', 'quickview', 'previousSpend', 'period', 'budgetTx', 'budgetUsed', 'reportRows', 'graph'];
  const context = { Date: FrozenDate, window: { veloquidViewMonth: () => '2026-03' }, location: { hash: '#dashboard' }, transactions: [], dashboardFilterTags: new Set(['Food', 'Travel']), filterFrom: '', filterTo: '', search: '', category: 'All categories', accountFilter: 'all', directionFilter: 'all', sortBy: 'date', dashboardView: 0, dashboardCredits: false, selectedSpend: '', tagItems: [], originalPalette: Array(10).fill('#123456'), safeColor: x => x, esc: x => String(x), money: x => Number(x).toFixed(2), fmtDate: x => x, budgets: [], budgetStart: '2026-01-31', budgetDuration: 'Monthly', uiSettings: {}, totalPositive: () => 200, totalNegative: () => -50, reportGrouping: 'Monthly', accounts: [], plannerAccounts: new Set(), events: [], chartTab: 'spending', hidden: false, render() {}, months: [], month: 0, page: 'dashboard', $: () => null, ...Object.fromEntries(names.map(name => [name, undefined])), ...changes };
  vm.createContext(context); vm.runInContext(source, context, { filename: 'ui/analytics-bridge.js' }); return context;
}
const row = (date, amountMinor = '-1000', extra = {}) => ({ id: date, date, amountMinor, amount: Number(amountMinor) / 100, name: 'Synthetic', category: 'Food', account: 'cash', tagId: 'uncategorised', ...extra });
const dates = rows => Array.from(rows, row => row.date);
const points = svg => /<polyline points="([^"]+)"/.exec(svg)[1].split(' ').map(point => point.split(',').map(Number));

test('monthly budgets clamp month-end anchor, net refunds in tracked tags and exclude transfers', () => {
  const a = analytics({ transactions: [row('2026-02-27'), row('2026-02-28'), row('2026-03-30'), row('2026-03-31'), row('2026-03-10', '200'), row('2026-03-11', '-900', { transferId: 'transfer' }), row('2026-03-12', '-900', { excludeFromReports: true }), row('2026-03-13', '-900', { category: 'Travel' })] });
  const budget = { tags: ['Food'] };
  assert.deepEqual(dates(a.budgetTx(budget)), ['2026-02-28', '2026-03-30', '2026-03-10']); assert.equal(a.budgetUsed(budget), 18);
});
test('weekly and four-weekly budgets include start and exclude next period boundary', () => {
  for (const [duration, anchor, start, end] of [['Weekly', '2026-03-01', '2026-03-15', '2026-03-22'], ['Four-weekly', '2026-02-01', '2026-03-01', '2026-03-29']]) {
    const a = analytics({ budgetDuration: duration, budgetStart: anchor, transactions: [row(start), row(end)] });
    assert.deepEqual(dates(a.budgetTx({ tags: ['Food'] })), [start]);
  }
});
test('historical selected month uses the cycle containing its first day and leap-year anchors', () => {
  const a = analytics({ window: { veloquidViewMonth: () => '2024-03' }, budgetStart: '2024-01-31', transactions: [row('2024-02-28'), row('2024-02-29'), row('2024-03-30'), row('2024-03-31')] });
  assert.deepEqual(dates(a.budgetTx({ tags: ['Food'] })), ['2024-02-29', '2024-03-30']);
});
test('transaction list defaults to selected month and explicit date bounds span months inclusively', () => {
  const a = analytics({ transactions: [row('2026-02-28'), row('2026-03-01'), row('2026-03-31'), row('2026-04-01')] });
  assert.deepEqual(dates(a.filteredTransactions()), ['2026-03-31', '2026-03-01']);
  a.filterFrom = '2026-02-28'; a.filterTo = '2026-03-01';
  assert.deepEqual(dates(a.filteredTransactions()), ['2026-03-01', '2026-02-28']);
  a.directionFilter = 'in'; assert.equal(a.filteredTransactions().length, 0);
});
test('quarterly report rows include all calendar boundaries and omit transfers/excluded records', () => {
  const a = analytics({ reportGrouping: 'Quarterly', transactions: [row('2025-12-31'), row('2026-01-01'), row('2026-03-31', '500'), row('2026-04-01'), row('2026-03-15', '-100', { transferId: 't' }), row('2026-03-16', '-100', { excludeFromReports: true })] });
  const report = a.reportRows(); assert.equal(report.start, '2026-01-01'); assert.equal(report.end, '2026-03-31'); assert.equal(report.span, 3);
  assert.deepEqual(dates(report.rows), ['2026-01-01', '2026-03-31']);
});
test('spend and pie net category refunds and keep optional money-in-and-out totals', () => {
  const a = analytics({ transactions: [row('2026-03-01', '-1001'), row('2026-03-02', '201'), row('2026-03-03', '-999', { transferId: 't' }), row('2026-02-01', '-300')] });
  assert.equal(a.spend(), 8); assert.equal(a.previousSpend(), 3);
  assert.match(a.pie(), /pie-total">8\.00</); a.dashboardCredits = true; assert.match(a.pie(), /pie-total">12\.02</);
  a.dashboardView = 1; assert.match(a.pie(), /pie-total">3\.00</);
});
test('quickview uses six recorded calendar months, nets refunds, ignores transfers, and totals saved budgets', () => {
  const a = analytics({ transactions: [row('2025-09-30', '-99999'), row('2025-10-01', '-1000'), row('2026-03-01', '-2000'), row('2026-03-02', '500'), row('2026-03-03', '-9000', { transferId: 't' })], budgets: [{ tags: ['Food'], limit: 50 }] });
  const html = a.quickview(); assert.match(html, /Recorded monthly mean \(2025-10 to 2026-03\): 4\.16/); assert.match(html, /Spend 15\.00 \/ targets 50\.00/); assert.match(html, /2 untagged transactions/); assert.match(html, /Recorded balances today 150\.00/);
});
test('spending graph cumulatively counts only selected-month outgoing records', () => {
  const a = analytics({ transactions: [row('2026-02-28', '-99000'), row('2026-03-01', '-1000'), row('2026-03-02', '500'), row('2026-03-31', '-1000'), row('2026-03-15', '-9000', { transferId: 't' })] });
  const series = points(a.graph()); assert.equal(series.length, 32);
  assert.equal(series[0][1], 180); assert.equal(series[1][1], 110); assert.equal(series[2][1], 110); assert.equal(series.at(-1)[1], 40);
});
test('planner 30-day projection includes overdue once and excludes paid, unselected, and end-boundary predictions', () => {
  const strong = [{}, {}], small = [{}, {}];
  const nodes = { '#main .planner-totals': { querySelectorAll: selector => selector === 'strong' ? strong : small }, '#main': { querySelectorAll: () => [] } };
  const a = analytics({ page: 'planner', $: selector => nodes[selector] ?? null, accounts: [{ id: 'cash', signedMinor: '10000' }, { id: 'other', signedMinor: '99999' }], plannerAccounts: new Set(['cash']), events: [row('2026-03-01', '-1000', { account: 'cash' }), row('2026-03-15', '-2000', { account: 'cash' }), row('2026-03-16', '5000', { account: 'cash' }), row('2026-04-13', '-1000', { account: 'cash' }), row('2026-04-14', '-99000', { account: 'cash' }), row('2026-03-15', '-99000', { account: 'cash', paid: true }), row('2026-03-15', '-99000', { account: 'other' })] });
  const series = points(a.graph(true)); assert.equal(series.length, 31);
  // Opening 100, first-day 70, next-day 120, final 110. Scale spans 0..120.
  for (const [index, expected] of [[0, 100], [1, 70], [2, 120], [30, 110]]) assert.ok(Math.abs(series[index][1] - (180 - expected / 120 * 140)) < 1e-8);
  a.render(); assert.equal(strong[0].textContent, '10.00'); assert.equal(strong[1].textContent, '110.00');
});
test('balance graph uses recorded selected-month snapshots and never invents missing history', () => {
  const empty = analytics({ chartTab: 'balance' }); assert.match(empty.graph(), /No recorded balance snapshots/);
  const a = analytics({ chartTab: 'balance', window: { veloquidViewMonth: () => '2026-03', veloquidBalanceSnapshots: [{ date: '2026-02-28', totalMinor: '999999' }, { date: '2026-03-01', totalMinor: '10000' }, { date: '2026-03-15', totalMinor: '5000' }] } });
  const series = points(a.graph()); assert.equal(series.length, 2); assert.equal(series[0][1], 40); assert.equal(series[1][1], 110);
});

test('spending graph excludes transfers and report-excluded rows regardless of transaction-list route', () => {
  const a = analytics({ transactions: [row('2026-03-01', '-1000'), row('2026-03-02', '-9000', { transferId: 'transfer' }), row('2026-03-03', '-9000', { excludeFromReports: true })] });
  const dashboard = points(a.graph());
  for (const hash of ['#transactions', '#transactiondetail']) {
    a.location.hash = hash;
    assert.deepEqual(points(a.graph()), dashboard);
  }
});
