"use strict";
(() => {
  const current = () =>
    window.veloquidViewMonth?.() || new Date().toISOString().slice(0, 7);
  const shift = (value, n) => {
    const d = new Date(value.slice(0, 7) + "-01T12:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + n);
    return d.toISOString().slice(0, 10);
  };
  const offset = (value, n) =>
    new Date(Date.parse(value + "T12:00:00Z") + n * 86400000)
      .toISOString()
      .slice(0, 10);
  const cents = (row) =>
    BigInt(row.amountMinor ?? Math.round(row.amount * 100));
  const sum = (rows) => rows.reduce((total, row) => total + cents(row), 0n);
  // Refunds: money back into a spending category (not Income, Uncategorised or
  // pot transfers) reduces that category's spending instead of being ignored.
  const refund = (t) =>
    t.amount > 0 && !t.transferId && !t.excludeFromReports &&
    !["Income", "Uncategorised", "Pot transfer"].includes(t.category);
  const spendRow = (t) => t.amount < 0 || refund(t);
  window.veloquidIsRefund = refund;
  monthTx = () =>
    transactions.filter(
      (t) =>
        t.date.startsWith(current()) &&
        ((!t.transferId && !t.excludeFromReports) ||
          ["transactions", "transactiondetail"].includes(
            location.hash.slice(1),
          )),
    );
  spend = (category) =>
    -Number(
      sum(
        monthTx().filter(
          (t) =>
            !t.transferId &&
            !t.excludeFromReports &&
            spendRow(t) &&
            dashboardFilterTags.has(t.category) &&
            (!category || t.category === category),
        ),
      ),
    ) / 100;
  filteredTransactions = function () {
    return transactions
      .filter(
        (t) =>
          (filterFrom || filterTo || t.date.startsWith(current())) &&
          (!search ||
            (t.name + " " + t.category)
              .toLowerCase()
              .includes(search.toLowerCase())) &&
          (category === "All categories" || t.category === category) &&
          (accountFilter === "all" || t.account === accountFilter) &&
          (directionFilter === "all" ||
            (directionFilter === "out" ? t.amount < 0 : t.amount > 0)) &&
          (!filterFrom || t.date >= filterFrom) &&
          (!filterTo || t.date <= filterTo),
      )
      .sort((a, b) =>
        sortBy === "description"
          ? a.name.localeCompare(b.name)
          : sortBy === "amount"
            ? Math.abs(b.amount) - Math.abs(a.amount)
            : b.date.localeCompare(a.date),
      );
  };
  pie = function () {
    const selected =
        dashboardView === 1 ? shift(current(), -1).slice(0, 7) : current(),
      rows = transactions.filter(
        (t) =>
          !t.transferId &&
          !t.excludeFromReports &&
          t.date.startsWith(selected) &&
          dashboardFilterTags.has(t.category) &&
          (dashboardCredits || t.amount < 0 || refund(t)),
      ),
      groups = new Map();
    for (const row of rows) {
      let amount = cents(row);
      if (amount < 0n) amount = -amount;
      else if (!dashboardCredits && refund(row)) amount = -amount;
      groups.set(row.category, (groups.get(row.category) || 0n) + amount);
    }
    const entries = [...groups].filter(([, amount]) => amount > 0n),
      total = entries.reduce((value, [, amount]) => value + amount, 0n);
    if (!total)
      return '<p class="pie-title">Spending</p><div class="empty"><h2>Nothing to see yet</h2><p>No saved transactions match this period and category selection.</p></div>';
    let cumulative = 0;
    const segments = entries
      .map(([name, amount], i) => {
        const start = cumulative;
        cumulative += (Number(amount) * 100) / Number(total);
        return `${safeColor(tagItems.find((t) => t.name === name)?.color || originalPalette[i % 10])} ${start}% ${cumulative}%`;
      })
      .join(",");
    return `<p class="pie-title">Spending</p><div class="pie" role="img" aria-label="Saved transaction categories" style="background:conic-gradient(${segments})"><span class="pie-total">${money(Number(total) / 100)}</span></div><div class="pie-key">${entries.map(([name], i) => `<button data-spend="${esc(name)}" class="${selectedSpend === name ? "chosen" : ""}"><i style="background:${safeColor(tagItems.find((t) => t.name === name)?.color || originalPalette[i % 10])}"></i>${esc(name)}</button>`).join("")}</div><div class="pie-detail">${groups.has(selectedSpend) ? `<strong>${esc(selectedSpend)}</strong><span>${money(Number(groups.get(selectedSpend)) / 100)}</span><button class="source-action" data-spend-transactions>VIEW TRANSACTIONS</button>` : "<span>Tap a category to see transactions</span>"}</div>`;
  };
  quickview = function () {
    const periods = Array.from({ length: 6 }, (_, i) =>
        shift(current(), i - 5).slice(0, 7),
      ),
      amounts = periods.map(
        (value) =>
          -sum(
            transactions.filter(
              (t) =>
                !t.transferId &&
                !t.excludeFromReports &&
                spendRow(t) &&
                t.date.startsWith(value),
            ),
          ),
      ),
      maximum = Math.max(...amounts.map(Number), 1),
      mean = amounts.reduce((a, b) => a + b, 0n) / 6n,
      used = budgets.reduce((total, b) => total + budgetUsed(b), 0),
      target = budgets.reduce((total, b) => total + b.limit, 0),
      untagged = monthTx().filter(
        (t) =>
          !t.transferId && !t.excludeFromReports && t.tagId === "uncategorised",
      ).length;
    return `<div class="quickview"><label class="launch">Show on app launch<input id="launch-quickview" type="checkbox" ${uiSettings.launchQuickView ? "checked" : ""}></label>${[
      [
        "Average Spend",
        `<div class="average-bars">${amounts.map((amount, i) => `<span title="${periods[i]}" style="height:${(Number(amount) * 72) / maximum}px;background:${originalPalette[i % 10]}"></span>`).join("")}</div><p>Recorded monthly mean (${periods[0]} to ${periods[5]}): ${money(Number(mean) / 100)}. Missing transactions are not estimated.</p>`,
        "View Spend Report",
        "reports",
      ],
      [
        "Budgets Overview",
        `<div class="native-budget-track"><div style="width:${Math.min(100, (used / Math.max(target, 1)) * 100)}%;background:#ffc800"></div></div><p>Spend ${money(used)} / targets ${money(target)}. Budgets may overlap.</p>`,
        "View Budgets",
        "budgets",
      ],
      [
        "Untagged transactions",
        `<p>${untagged} untagged transactions in the selected month.</p>`,
        "Tag transactions",
        "transactions",
      ],
      [
        "Accounts",
        `<p>Recorded balances today ${money(totalPositive() + totalNegative())}</p>`,
        "View accounts",
        "accounts",
      ],
    ]
      .map(
        ([title, body, label, url]) =>
          `<section class="quick-card"><h2>${title}</h2><div>${body}</div><a href="#${url}">${label}</a></section>`,
      )
      .join("")}</div>`;
  };
  previousSpend = (category) =>
    -Number(
      sum(
        transactions.filter(
          (t) =>
            t.date.startsWith(shift(current(), -1).slice(0, 7)) &&
            !t.transferId &&
            !t.excludeFromReports &&
            dashboardFilterTags.has(t.category) &&
            spendRow(t) &&
            (!category || t.category === category),
        ),
      ),
    ) / 100;
  period = () =>
    `<div class="period"><button data-view-month="-1" aria-label="Previous month">‹</button><input id="view-month" type="month" min="1900-01" max="9998-12" aria-label="Report month" value="${current()}"><button data-view-month="1" aria-label="Next month">›</button></div>`;
  function monthly(anchor, n) {
    const day = Number(anchor.slice(8)),
      base = shift(anchor, n),
      last = Number(offset(shift(base, 1), -1).slice(8));
    return base.slice(0, 8) + String(Math.min(day, last)).padStart(2, "0");
  }
  function budgetWindow() {
    const today = new Date().toISOString().slice(0, 10),
      reference = current() === today.slice(0, 7) ? today : current() + "-01",
      anchor = budgetStart;
    if (reference < anchor)
      return {
        start: anchor,
        end:
          budgetDuration === "Monthly"
            ? monthly(anchor, 1)
            : offset(anchor, budgetDuration === "Weekly" ? 7 : 28),
      };
    if (budgetDuration !== "Monthly") {
      const days = budgetDuration === "Weekly" ? 7 : 28,
        n = Math.floor(
          (Date.parse(reference + "T12:00:00Z") -
            Date.parse(anchor + "T12:00:00Z")) /
            (86400000 * days),
        );
      return {
        start: offset(anchor, n * days),
        end: offset(anchor, (n + 1) * days),
      };
    }
    let n =
      (Number(reference.slice(0, 4)) - Number(anchor.slice(0, 4))) * 12 +
      Number(reference.slice(5, 7)) -
      Number(anchor.slice(5, 7));
    if (monthly(anchor, n) > reference) n--;
    return { start: monthly(anchor, n), end: monthly(anchor, n + 1) };
  }
  budgetTx = (budget) => {
    const range = budgetWindow();
    return transactions.filter(
      (t) =>
        t.date >= range.start &&
        t.date < range.end &&
        !t.transferId &&
        !t.excludeFromReports &&
        spendRow(t) &&
        (budget.tags || []).includes(t.category),
    );
  };
  budgetUsed = (budget) => -Number(sum(budgetTx(budget))) / 100;
  reportRows = function () {
    const span = { Monthly: 1, Quarterly: 3, "Half-yearly": 6, Yearly: 12 }[
        reportGrouping
      ],
      start = shift(current(), 1 - span),
      end = offset(shift(current(), 1), -1);
    return {
      rows: transactions.filter(
        (t) =>
          !t.transferId &&
          !t.excludeFromReports &&
          t.date >= start &&
          t.date <= end,
      ),
      span,
      start,
      end,
    };
  };
  function projection() {
    const base = new Date().toISOString().slice(0, 10),
      end = offset(base, 30),
      opening = accounts
        .filter((a) => plannerAccounts.has(a.id))
        .reduce(
          (total, a) =>
            total + BigInt(a.signedMinor ?? Math.round(a.balance * 100)),
          0n,
        ),
      rows = events.filter(
        (e) => !e.paid && plannerAccounts.has(e.account) && e.date < end,
      );
    let value = opening;
    const points = [value];
    for (let day = 0; day < 30; day++) {
      const date = offset(base, day);
      value += sum(
        rows.filter((e) => (day === 0 ? e.date <= date : e.date === date)),
      );
      points.push(value);
    }
    return { base, end, opening, closing: value, points };
  }
  graph = function (planner = false) {
    let values, labels, description;
    if (!planner && chartTab === "balance") {
      const rows = (window.veloquidBalanceSnapshots || []).filter((row) =>
        row.date.startsWith(current()),
      );
      if (!rows.length)
        return '<p class="empty">No recorded balance snapshots for this month. New account or transaction changes record a daily snapshot; older values are not invented.</p>';
      values = rows.map((row) => BigInt(row.totalMinor));
      labels = [
        rows[0].date,
        rows[Math.floor((rows.length - 1) / 2)].date,
        rows[rows.length - 1].date,
      ];
      description =
        "Recorded total balance snapshots for included accounts (latest recorded value per UTC day)";
    } else if (planner) {
      const data = projection();
      values = data.points;
      labels = [data.base, offset(data.base, 15), data.end];
      description =
        "30-day projected balance from recorded balances and unpaid saved predictions, including overdue predictions on the first day";
    } else {
      const count = Number(offset(shift(current(), 1), -1).slice(8));
      let value = 0n;
      values = [0n];
      for (let n = 1; n <= count; n++) {
        value -= sum(
          monthTx().filter(
            (t) => !t.transferId && !t.excludeFromReports && t.amount < 0 && Number(t.date.slice(8)) === n,
          ),
        );
        values.push(value);
      }
      labels = [
        current() + "-01",
        current() + "-15",
        offset(shift(current(), 1), -1),
      ];
      description = "Cumulative outgoing transactions for the selected month";
    }
    const numbers = values.map((v) => Number(v) / 100),
      low = Math.min(...numbers, 0),
      high = Math.max(...numbers, 1),
      height = high - low || 1,
      line = numbers
        .map(
          (v, i) =>
            `${35 + (i * 550) / Math.max(1, numbers.length - 1)},${180 - ((v - low) / height) * 140}`,
        )
        .join(" ");
    return `<svg class="chart" viewBox="0 0 640 220" role="img" aria-label="${description}">${[0, 1, 2, 3].map((i) => `<line class="grid-line" x1="35" x2="585" y1="${40 + (i * 140) / 3}" y2="${40 + (i * 140) / 3}"></line><text x="590" y="${44 + (i * 140) / 3}">${hidden ? "••" : ((high - (i * height) / 3) / 1000).toFixed(1) + "k"}</text>`).join("")}<polyline points="${line}" fill="none" stroke="#2196f3" stroke-width="2.5"></polyline>${numbers.length === 1 ? `<circle cx="35" cy="${180 - ((numbers[0] - low) / height) * 140}" r="4" fill="#2196f3"></circle>` : ""}${labels.map((date, i) => `<text x="${35 + i * 275}" y="210" text-anchor="middle">${fmtDate(date)}</text>`).join("")}</svg>`;
  };
  const beforeRender = render;
  render = function () {
    months.splice(
      0,
      months.length,
      ...[-2, -1, 0].map((n) =>
        new Intl.DateTimeFormat("en-GB", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        }).format(new Date(shift(current(), n) + "T12:00:00Z")),
      ),
    );
    month = 2;
    beforeRender();
    if (page === "planner") {
      const data = projection(),
        head = $("#main .planner-date");
      if (head)
        head.innerHTML = `<strong>${fmtDate(data.base)}</strong><span>Next 30 days</span>`;
      const strip = $("#main .day-strip");
      if (strip)
        strip.innerHTML = Array.from({ length: 7 }, (_, i) => {
          const date = new Date(offset(data.base, i) + "T12:00:00Z");
          return `<div class="${i === 0 ? "selected" : ""}"><small>${new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(date)}</small><span>${date.getUTCDate()}</span></div>`;
        }).join("");
      const values = $("#main .planner-totals");
      if (values) {
        const strong = values.querySelectorAll("strong");
        strong[0].textContent = money(
          Number(data.closing - data.opening) / 100,
        );
        strong[1].textContent = money(Number(data.closing) / 100);
        const labels = values.querySelectorAll("small");
        labels[0].textContent = "PREDICTED IN / OUT · 30 DAYS";
        labels[1].textContent = "PROJECTED BALANCE · 30 DAYS";
      }
      for (const el of $("#main").querySelectorAll(".offline-info"))
        el.textContent =
          "Saved predictions. The 30-day projection uses recorded balances and unpaid selected predictions, includes overdue predictions on day one, and excludes paid markers. It does not make payments or include interest/fees unless entered as predictions.";
    }
    if (page.startsWith("budget") || page === "presetbudgets") {
      const range = budgetWindow();
      for (const el of $("#main").querySelectorAll(".offline-info"))
        if (
          /Spending|spending|period controls|period settings|sample month/.test(
            el.textContent,
          )
        )
          el.textContent = `Budget targets and tags are saved. Gross outgoing transactions are counted from ${range.start} to ${offset(range.end, -1)}. Incoming refunds are reported separately.`;
    }
    const title = $("#main .pie-title");
    if (title)
      title.textContent =
        (dashboardCredits ? "Money in and out · " : "Spending · ") +
        (dashboardView === 1 ? months[1] : months[2]);
    if (page === "reports")
      for (const el of $("#main").querySelectorAll(".offline-info"))
        el.textContent = el.textContent.replace(
          /sample records/g,
          "saved records",
        );
  };
})();
