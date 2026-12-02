"use strict";
// Compatibility layer for the complete selected UI. Financial writes stay server-owned.
(() => {
  const labels = {
    current: "Current account",
    savings: "Savings account",
    cash: "Manual account",
    credit_card: "Credit card",
    catalogue: "Catalogue / retail credit",
    loan: "Loan",
    mortgage: "Mortgage",
  };
  const kinds = {
    "Current account": "current",
    "Savings account": "savings",
    "Credit card": "credit_card",
    "Manual account": "cash",
    "Catalogue / retail credit": "catalogue",
    "Store card": "catalogue",
    "Other credit account": "loan",
    Loan: "loan",
    Mortgage: "mortgage",
    "Other account": "cash",
  };
  let owner = "",
    busy = false,
    sessionReady = false,
    pendingKey = "",
    pendingBody = null;
  const storageKey = () => `veloquid-pending-account:${owner}`;
  function signInAgain() {
    sessionReady = false;
    accounts.splice(0);
    seedAccounts.splice(0);
    document.querySelector(".complete-ui")?.replaceChildren();
    location.replace("/login");
    throw new Error("Sign in again to continue.");
  }
  async function request(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      cache: "no-store",
      headers: {
        ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        "X-Veloquid-Owner": owner,
        ...options.headers,
      },
    });
    const data = await response.json();
    if (
      response.status === 401 ||
      (response.status === 409 && data.error?.startsWith("Sign-in changed"))
    )
      return signInAgain();
    if (!response.ok) {
      const error = new Error(data.error || "Unable to complete this change.");
      error.status = response.status;
      throw error;
    }
    return data;
  }
  async function checkSession() {
    sessionReady = false;
    const data = await request("/api/auth/session");
    if (data.user?.id !== owner) return signInAgain();
    sessionReady = true;
  }
  function hydrate(rows) {
    const mapped = rows.map((a) => ({
      id: a.id,
      name: a.name,
      bank: a.provider,
      type: a.parentAccountId ? "Pot" : a.displayType || labels[a.kind],
      serverKind: a.kind,
      version: a.version,
      balance: Number(a.signedMinor) / 100,
      signedMinor: a.signedMinor,
      included: a.included !== false,
      limit: a.limitMinor == null ? null : Number(a.limitMinor) / 100,
      payment: a.paymentMinor == null ? null : Number(a.paymentMinor) / 100,
      due: a.due || "",
      statementAsOf: a.statementAsOf || "",
      parentAccountId: a.parentAccountId || "",
      balanceType: a.balanceType || "",
      balanceObservedAt: a.balanceObservedAt || "",
      logo: window.veloquidInstitutionLogo?.(a.provider) || "assets/account-balance.svg",
      mark: a.provider.slice(0, 1),
      color: "",
    }));
    accounts.splice(0, accounts.length, ...mapped);
    seedAccounts.splice(0, seedAccounts.length, ...structuredClone(mapped));
  }
  async function refresh() {
    const data = await request("/api/accounts");
    hydrate(data.accounts);
    if (window.veloquidPlannerRefresh) await window.veloquidPlannerRefresh();
    if (window.veloquidLedgerRefresh) await window.veloquidLedgerRefresh();
    render();
  }
  function clearPending() {
    pendingKey = "";
    pendingBody = null;
    sessionStorage.removeItem(storageKey());
  }
  async function resolvePending() {
    if (!pendingKey) return null;
    const data = await request(
      "/api/accounts?command=" + encodeURIComponent(pendingKey),
    );
    if (data.receipt) {
      await refresh();
      clearPending();
      return data.receipt;
    }
    return null;
  }
  async function command(body) {
    if (!sessionReady)
      throw new Error("Session needs checking. Reload before saving.");
    await checkSession();
    // Resolve an uncertain earlier response before permitting another command.
    if (pendingKey) {
      const resolved = await resolvePending();
      if (resolved) {
        toast(
          "Earlier change was saved. Review your accounts before saving another change.",
        );
        return null;
      }
      if (pendingBody && JSON.stringify(body) !== pendingBody)
        throw new Error(
          "Retry the original change or reload before changing its details.",
        );
    }
    if (!pendingKey) {
      pendingKey = crypto.randomUUID();
      sessionStorage.setItem(storageKey(), pendingKey);
    }
    pendingBody = JSON.stringify(body);
    let result;
    try {
      result = await request("/api/account-commands", {
        method: "POST",
        headers: { "Idempotency-Key": pendingKey },
        body: pendingBody,
      });
    } catch (error) {
      if (error.status === 400 || error.status === 404) {
        // Keep the key in case an earlier request is still finishing.
        pendingBody = null;
      } else if (error.status === 409) {
        const resolved = await resolvePending();
        if (resolved) {
          toast("Earlier change was saved. Review your accounts.");
          return null;
        }
        clearPending();
        await refresh();
      }
      throw error;
    }
    try {
      await refresh();
    } catch {
      sessionReady = false;
      throw new Error(
        "Change saved. Reload to refresh the account list before making another change.",
      );
    }
    clearPending();
    return result;
  }
  async function saving(work) {
    if (busy) return;
    busy = true;
    document.body.classList.add("account-saving");
    try {
      await work();
    } catch (error) {
      toast(error.message || "Unable to save. Retry the same change.");
    } finally {
      busy = false;
      document.body.classList.remove("account-saving");
    }
  }
  function details(row, provider, signed = false) {
    const kind = kinds[row.type];
    if (!kind) throw new Error("Choose an account type.");
    const debt = ["credit_card", "catalogue", "loan", "mortgage"].includes(
      kind,
    );
    return {
      name: row.name,
      provider: provider || "Manual",
      displayType: row.type,
      kind,
      balance: String(
        debt
          ? signed
            ? -Number(row.balance)
            : Math.abs(Number(row.balance))
          : row.balance,
      ),
      included: row.included !== false,
      limit: row.limit == null ? null : String(row.limit),
      payment: row.payment == null ? null : String(row.payment),
      due: row.due || "",
    };
  }
  window.veloquidSaveFlow = () =>
    saving(async () => {
      if (flowCommitted || (flowMethod === "manual" && !flowDraft.name)) return;
      const rows =
        flowMethod === "manual"
          ? [{ ...flowDraft, type: flowType }]
          : discoveredAccounts().filter(
              (a) =>
                flowChosen.has(a.id) &&
                (!flowMatches[a.id] || flowMatches[a.id] === "new"),
            );
      if (!rows.length) {
        flowCreated = [];
        flowCommitted = true;
        flowGo("bankcomplete");
        return;
      }
      const result = await command({
        action: "accounts.create",
        accounts: rows.map((row) => details(row, selectedBank.name, flowMethod === "manual")),
      });
      if (!result) return;
      flowCreated = accounts.filter((a) => result.ids.includes(a.id));
      flowCommitted = true;
      flowGo("bankcomplete");
    });
  window.veloquidRemoveAccount = () =>
    saving(async () => {
      const account = accounts.find((a) => a.id === selectedAccountId);
      if (!account) return;
      if (
        !confirm(
          "Permanently remove this demo account? Linked predictions and transactions will be kept unassigned, and reviewed statements will be kept as history. This cannot be undone.",
        )
      )
        return;
      const result = await command({
        action: "account.remove",
        id: account.id,
        version: account.version,
      });
      if (result) {
        location.hash = "accounts";
        render();
        toast("Account removed.");
      }
    });
  const beforeBankEdit = openBankForm;
  openBankForm = function (edit = false) {
    beforeBankEdit(edit);
    $("#bank-payment-block")?.remove();
    const row = edit ? accounts.find((a) => a.id === selectedAccountId) : null;
    const block = document.createElement("div");
    block.id = "bank-payment-block";
    block.innerHTML = `<label for="bank-provider">Institution / provider (label only)</label><input id="bank-provider" maxlength="80" value="${esc(row?.bank || selectedBank.name || "Manual")}"><label for="bank-payment">Minimum / planned payment (£), optional</label><input id="bank-payment" type="number" min="0" max="1000000" step="0.01" value="${row?.payment ?? ""}"><label for="bank-due">Payment due date, optional</label><input id="bank-due" type="date" value="${esc(row?.due || "")}">`;
    $("#bank-balance").after(block);
  };
  document.addEventListener(
    "submit",
    (event) => {
      if (event.target.id !== "bank-form") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      void saving(async () => {
        const existing = editingAccount
          ? accounts.find((a) => a.id === selectedAccountId)
          : null;
        if (editingAccount && !existing)
          throw new Error("Reload this account before editing.");
        const row = {
          ...existing,
          name: $("#bank-name").value.trim(),
          type: $("#bank-type").value,
          balance: $("#bank-balance").value,
          included: $("#bank-included").checked,
          limit: $("#bank-limit")?.value || null,
          payment: $("#bank-payment")?.value || null,
          due: $("#bank-due")?.value || "",
        };
        const account = details(
          row,
          $("#bank-provider")?.value || existing?.bank || selectedBank.name,
          true,
        );
        const result = await command(
          existing
            ? {
                action: "account.update",
                id: existing.id,
                version: existing.version,
                account,
              }
            : { action: "accounts.create", accounts: [account] },
        );
        if (result) {
          selectedAccountId = result.ids[0];
          $("#bank-dialog").close();
          location.hash = "accountdetail";
          render();
          toast("Account saved.");
        }
      });
    },
    true,
  );
  names.bankcomplete = featureTitles.bankcomplete = extraTitles.bankcomplete = "Accounts saved";
  // Keep the preserved flow layout while describing its connected behaviour.
  flowHeader = function (step) {
    return `<div class="flow-progress"><span>Add accounts</span><span>${esc(String(step).replace("Preview complete", "Complete"))}</span></div><p class="offline-info">Manual accounts are saved to your workspace. Monzo connects live; other banks use statements or manual entry until an Open Banking provider is approved.</p>`;
  };
  const renderSelectedUi = render;
  render = function () {
    renderSelectedUi();
    if (page === "accountdetail") {
      $("#main .account-detail-banner")?.replaceChildren(
        document.createTextNode("Saved demo account · No live bank connection"),
      );
      const notice = $("#main > .offline-info");
      if (notice)
        notice.textContent =
          "Account and transaction changes are saved. Entries already included in a balance anchor are not counted twice; history-only imports do not post to the balance.";
      const row = accounts.find((a) => a.id === selectedAccountId);
      if (notice && row?.statementAsOf)
        notice.textContent +=
          " Statement closing anchor: " + row.statementAsOf + ".";
    }
    const institutionNote = document.querySelector("#main .institution-identity small");
    if (institutionNote) institutionNote.textContent = selectedBank.key === "manual"
      ? "Manual entry · saved to your workspace"
      : "Institution label · live connection support unconfirmed";
    if (page === "bankmanual") {
      const review = document.querySelector("#flow-manual-form .source-action");
      if (review) review.textContent = "Review account";
      const note = document.querySelector("#flow-manual-form .offline-info");
      if (note) note.textContent = `Type: ${flowType}. These details are saved manually; no bank login or payment is involved.`;
    }
    if (page === "bankmanual" && ["Credit card", "Loan", "Mortgage"].includes(flowType)) {
      const label = document.querySelector('label[for="flow-account-balance"]');
      if (label) label.textContent = "Signed balance (£), negative if you owe";
    }
    if (page === "bankcomplete") {
      const heading = $("#main .detail-content h2");
      if (heading) heading.textContent = "Accounts saved";
      const paragraph = $("#main .detail-content > p");
      if (paragraph)
        paragraph.textContent = `${flowCreated.length} demo account${flowCreated.length === 1 ? "" : "s"} saved to your workspace. Existing matches remain unchanged.`;
    }
    if (page === "bankreview") {
      const heading = document.querySelector("#main .detail-content h2");
      if (heading) heading.textContent = "Review account";
      const save = document.querySelector("[data-flow-confirm]");
      if (save) save.textContent = "Save account";
      for (const note of document.querySelectorAll("#main .offline-info"))
        if (note.textContent.startsWith("Only new sample accounts"))
          note.textContent = "Confirm to save this manual account. No bank connection, payment or background sync is started.";
      document.querySelectorAll(".review-account small").forEach((el) => {
        if (el.textContent === "Create in-memory sample account")
          el.textContent = "Save this account to your workspace";
      });
    }
    const note = $(".reference-note > span");
    if (note)
      note.textContent =
        "Veloquid · Saved demo workspace · Live bank feeds disabled";
  };
  window.addEventListener("focus", () => {
    if (owner)
      void checkSession().catch(() => {
        sessionReady = false;
        toast("Unable to check sign-in. Reload before saving.");
      });
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && owner)
      void checkSession().catch(() => {
        sessionReady = false;
        toast("Unable to check sign-in. Reload before saving.");
      });
  });
  window.veloquidAccountsHydrate = hydrate;
  window.veloquidWorkspace = {
    request,
    checkSession,
    get owner() {
      return owner;
    },
  };
  window.veloquidUiMount = async (bootstrap) => {
    owner = bootstrap.user.id;
    hydrate(bootstrap.accounts);
    pendingKey = sessionStorage.getItem(storageKey()) || "";
    if (
      pendingKey &&
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        pendingKey,
      )
    )
      clearPending();
    await checkSession();
    if (pendingKey) await resolvePending();
    if (window.veloquidProfileMount) await window.veloquidProfileMount();
    if (window.veloquidTagsMount) await window.veloquidTagsMount();
    if (window.veloquidBudgetsMount) await window.veloquidBudgetsMount();
    if (window.veloquidPlannerMount) await window.veloquidPlannerMount();
    if (window.veloquidLedgerMount) await window.veloquidLedgerMount();
    if (window.veloquidPreferencesMount)
      await window.veloquidPreferencesMount();
    if (window.veloquidStatementsMount) await window.veloquidStatementsMount();
    render();
    if (!$("#workspace-sign-out")) {
      const button = document.createElement("button");
      button.id = "workspace-sign-out";
      button.type = "button";
      button.textContent = "Sign out";
      button.addEventListener("click", () => {
        void request("/api/auth/logout", { method: "POST", body: "{}" })
          .then(() => location.replace("/login"))
          .catch((error) => toast(error.message));
      });
      $(".view-switch").appendChild(button);
    }
    const form = $("#bank-form");
    form.querySelector("[type=submit]").textContent = "Save account";
    document.querySelector("label[for=bank-balance]").textContent =
      "Signed balance (£), negative if you owe";
    form.querySelector(".offline-info").textContent =
      "Demo account details are saved. No live bank connection is made.";
  };
})();
