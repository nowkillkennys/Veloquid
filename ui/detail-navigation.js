"use strict";
// Detail URLs carry identifiers only. Saved records remain server-owned.
(() => {
  const parameters = { accountdetail: 'account', transactiondetail: 'transaction', budgetdetail: 'budget' };
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const route = () => location.hash.slice(1);
  let lastRoute = route(), lastAccount = selectedAccountId, lastTransaction = transactionId,
    lastBudgetIndex = budgetIndex, budgetId = '', intent = '', mounting = true;
  function restore() {
    const url = new URL(location.href), current = route();
    const value = url.searchParams.get(parameters[current]) || '';
    const id = uuid.test(value) ? value : '';
    if (current === 'accountdetail') selectedAccountId = id;
    if (current === 'transactiondetail') transactionId = id;
    if (current === 'budgetdetail') { budgetId = id; budgetIndex = -1; lastBudgetIndex = -1; }
    lastAccount = selectedAccountId;
    lastTransaction = transactionId;
    intent = '';
  }
  restore();
  // Existing handlers set globals before changing the fragment. Remember explicit
  // clicks too, because selecting the same record need not change its global.
  // Window capture must precede the legacy document capture handlers, which
  // may synchronously navigate even when selecting the unchanged index/ID.
  window.addEventListener('click', (event) => {
    const data = event.target.closest('button,a')?.dataset;
    if (data?.accountDetails) intent = 'accountdetail';
    if (data?.txDetail) intent = 'transactiondetail';
    if (data?.budgetDetail !== undefined) intent = 'budgetdetail';
  }, true);
  function changed(current) {
    return current === 'accountdetail' ? selectedAccountId !== lastAccount
      : current === 'transactiondetail' ? transactionId !== lastTransaction
      : current === 'budgetdetail' ? budgetIndex !== lastBudgetIndex : false;
  }
  const previousRender = render;
  render = function () {
    const current = route();
    if (current !== lastRoute && intent !== current && !changed(current)) restore();
    if (current === 'budgetdetail') {
      if (!mounting && (intent === current || budgetIndex !== lastBudgetIndex))
        budgetId = budgets[budgetIndex]?.id || '';
      budgetIndex = budgets.findIndex(b => b.id === budgetId);
    }
    const parameter = parameters[current];
    const id = current === 'accountdetail' ? selectedAccountId
      : current === 'transactiondetail' ? transactionId : budgetId;
    const url = new URL(location.href);
    for (const key of Object.values(parameters)) url.searchParams.delete(key);
    if (parameter && uuid.test(id)) url.searchParams.set(parameter, id);
    if (url.href !== location.href) history.replaceState(history.state, '', url.href);
    lastRoute = current;
    lastAccount = selectedAccountId;
    lastTransaction = transactionId;
    lastBudgetIndex = budgetIndex;
    intent = '';
    return previousRender.apply(this, arguments);
  };
  // Capture runs before the legacy hash listener. popstate is the authoritative
  // restoration signal for Back/Forward, including same-fragment detail entries.
  window.addEventListener('popstate', () => {
    const current = route();
    if (intent !== current && !changed(current)) restore();
    // Detail traversals may omit hashchange after query/history replacement.
    // Render those here, but never render form routes: doing so replaces fields
    // twice and changes flowGo's synchronous state during ordinary navigation.
    if (parameters[current]) render();
  }, true);
  window.addEventListener('hashchange', () => {
    const current = route();
    if (current !== lastRoute && intent !== current && !changed(current)) restore();
  }, true);
  const previousMount = window.veloquidUiMount;
  window.veloquidUiMount = async function () {
    try { return await previousMount.apply(this, arguments); }
    finally { mounting = false; }
  };
})();
