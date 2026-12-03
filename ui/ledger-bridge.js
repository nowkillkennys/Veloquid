"use strict";
(() => {
  let version = 0,
    saved = [];
  function apply() {
    transactions = saved.map((row) => ({
      ...row,
      amount: Number(row.amountMinor) / 100,
      category:
        row.bankMovement?.kind==='pot_transfer'&&row.tagId==='uncategorised'?"Pot transfer":
        tagItems.find((t) => t.id === row.tagId)?.name || "Uncategorised",
      displayCategory:row.bankMovement?.kind==='pot_transfer'&&row.tagId==='uncategorised'?"Pot transfer":null,
      initial: row.name.slice(0, 1),
    }));
    seedTransactions.splice(
      0,
      seedTransactions.length,
      ...structuredClone(transactions),
    );
  }
  async function refresh({background=false}={}) {
    const expectedOwner=window.veloquidWorkspace.owner;
    const data = await window.veloquidWorkspace.request("/api/ledger",background?{headers:{"X-Veloquid-Background":"true"}}:{});
    if(window.veloquidWorkspace.owner!==expectedOwner)return;
    version = data.version;
    saved = data.transactions;
    window.veloquidBalanceSnapshots = data.snapshots || [];
    window.veloquidAccountsHydrate(data.accounts);
    window.veloquidTagsHydrate(data.tagSet);
    if(!background){await window.veloquidBudgetsRefresh();
    await window.veloquidPlannerRefresh();}
    if(window.veloquidWorkspace.owner!==expectedOwner)return;
    apply();
  }
  window.veloquidLedgerRefresh = async (...args) => { const result = await refresh(...args); if (typeof Event === "function" && typeof window.dispatchEvent === "function") window.dispatchEvent(new Event("veloquid:data-changed")); return result; };
  window.veloquidLedgerVersion = () => version;
  function error(e) {
    if ($("#feature-dialog").open) $("#feature-error").textContent = e.message;
    toast(e.message);
  }
  async function command(input) {
    try {
      const done = await window.veloquidConnectedCommand(
        "ledger",
        "/api/ledger",
        { ...input, version },
        refresh,
      );
      if (done) {
        selectedTx.clear();
        if (
          $("#feature-dialog").open &&
          ["ledger-transaction", "assign-tags", "ledger-transfer"].includes(
            featureFormType,
          )
        )
          $("#feature-dialog").close();
        render();
        toast(
          "Transactions saved. Recorded balances reflect the selected posting option.",
        );
      }
      return done;
    } catch (e) {
      render();
      error(e);
      return false;
    }
  }
  window.veloquidLedgerCommand = command;
  const decimal = (value) => {
    let n = BigInt(value);
    if (n < 0n) n = -n;
    return `${n / 100n}.${String(n % 100n).padStart(2, "0")}`;
  };
  function editor(id) {
    const row = saved.find((t) => t.id === id);
    featureDialog(
      "ledger-transaction",
      id || "",
      row ? "Edit transaction" : "Add transaction",
      `<label>Description</label><input name="name" maxlength="80" required value="${esc(row?.name || "")}"><label>Amount (£)</label><input name="amount" type="number" min="0.01" max="1000000" step="0.01" required value="${row ? decimal(row.amountMinor) : ""}"><label>Direction</label><select name="direction"><option value="-1">Outgoing</option><option value="1" ${row && BigInt(row.amountMinor) > 0n ? "selected" : ""}>Incoming</option></select><label>Date</label><input name="date" type="date" min="1900-01-01" required value="${row?.date || new Date().toISOString().slice(0, 10)}"><label>Account</label><select name="account" ${row && !row.account ? "" : "required"}>${row && !row.account ? '<option value="">Unassigned (account removed)</option>' : ""}${accountOptions(row?.account)}</select><label>Tag</label><select name="tagId">${tagItems.map((t) => `<option value="${t.id}" ${row?.tagId === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select><label>Notes</label><input name="notes" maxlength="200" value="${esc(row?.notes || "")}"><label class="check-row"><input name="affectsBalance" type="checkbox" ${!row || (row.affectsBalance && row.account) ? "checked" : ""}> Update the recorded account balance when not already included in a balance anchor</label><label class="check-row"><input name="excludeFromReports" type="checkbox" ${row?.excludeFromReports ? "checked" : ""}> Exclude from spending and income reports (for example, an internal transfer)</label><p class="offline-info">Leave the balance option off for historical statement entries already reflected in your recorded balance. For entries outside a recorded closing anchor, edits/deletion reverse the old posted effect before applying new details. Entries already included in a reviewed statement or manual balance adjustment do not move that balance again.</p>${row ? `<button type="button" class="quiet danger" data-remove-transaction="${row.id}">Delete transaction</button>` : ""}`,
    );
    $("#feature-form").dataset.ledgerVersion = String(version);
    $("#feature-form button[type=submit]").textContent = "Save transaction";
    if (row?.transferId) {
      for (const field of $("#feature-form").querySelectorAll("input,select"))
        field.disabled = true;
      $("#feature-form button[type=submit]").hidden = true;
      const note = document.createElement("p");
      note.className = "offline-info";
      note.textContent =
        "Internal transfer: both sides are linked and excluded from spending reports. Delete the pair and recreate it to change its details.";
      $("#feature-fields").prepend(note);
      $("[data-remove-transaction]").textContent =
        "Delete both sides of transfer";
    } else $("#feature-form button[type=submit]").hidden = false;
  }
  const beforeDialog = featureDialog;
  featureDialog = function (...args) {
    beforeDialog(...args);
    if (args[0] === "assign-tags") {
      $("#feature-form").dataset.ledgerVersion = String(version);
      $("#feature-form button[type=submit]").textContent = "Save tags";
    }
  };
  function transferEditor() {
    featureDialog(
      "ledger-transfer",
      "",
      "Transfer between accounts",
      `<label>Description</label><input name="name" maxlength="80" value="Transfer" required><label>From account</label><select name="from" required>${accountOptions("")}</select><label>To account</label><select name="to" required>${accountOptions("")}</select><label>Amount (£)</label><input name="amount" type="number" min="0.01" max="1000000" step="0.01" required><label>Date</label><input name="date" type="date" min="1900-01-01" value="${new Date().toISOString().slice(0, 10)}" required><p class="offline-info">Records both sides in your ledger and updates recorded balances. This does not send money to a bank. Transfers are excluded from spending and income reports.</p>`,
    );
    $("#feature-form").dataset.ledgerVersion = String(version);
    $("#feature-form button[type=submit]").hidden = false;
    $("#feature-form button[type=submit]").textContent = "Record transfer";
  }
  window.addEventListener(
    "click",
    (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.hasAttribute("data-new-transfer")) {
        event.preventDefault();
        event.stopImmediatePropagation();
        transferEditor();
        return;
      }
      if (
        button.hasAttribute("data-new-transaction") ||
        button.hasAttribute("data-edit-tx")
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        editor(button.dataset.editTx);
      } else if (button.hasAttribute("data-remove-transaction")) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if ($("#feature-form").dataset.ledgerVersion !== String(version)) {
          error(new Error("Transactions changed. Reopen this editor."));
          return;
        }
        if (
          confirm(
            "Permanently delete this transaction? Its posted balance effect, if any, will be reversed.",
          )
        )
          void command({
            action: "transaction.remove",
            id: button.dataset.removeTransaction,
          });
      }
    },
    true,
  );
  window.addEventListener(
    "submit",
    (event) => {
      if (
        event.target.id !== "feature-form" ||
        !["ledger-transaction", "assign-tags", "ledger-transfer"].includes(
          featureFormType,
        )
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.target.dataset.ledgerVersion !== String(version)) {
        error(new Error("Transactions changed. Close and reopen this editor."));
        return;
      }
      const data = new FormData(event.target);
      if (featureFormType === "ledger-transfer") {
        void command({
          action: "transfer.create",
          from: String(data.get("from")),
          to: String(data.get("to")),
          amount: String(data.get("amount")),
          date: String(data.get("date")),
          name: String(data.get("name")),
        });
        return;
      }
      if (featureFormType === "assign-tags") {
        const tag = tagItems.find((t) => t.name === data.get("tag"));
        if (!tag) {
          error(new Error("Choose an available tag."));
          return;
        }
        void command({
          action: "transaction.tags",
          ids: featureFormId.split(","),
          tagId: tag.id,
        });
        return;
      }
      const raw = String(data.get("amount")),
        direction = String(data.get("direction"));
      if (!/^\d+(\.\d{1,2})?$/.test(raw) || !["-1", "1"].includes(direction)) {
        error(new Error("Enter a GBP amount with at most two decimal places."));
        return;
      }
      const transaction = {
        name: String(data.get("name")).trim(),
        amount: (direction === "-1" ? "-" : "") + raw,
        date: String(data.get("date")),
        account: String(data.get("account") || "") || null,
        tagId: String(data.get("tagId")),
        notes: String(data.get("notes") || ""),
        affectsBalance: data.has("affectsBalance"),
        excludeFromReports: data.has("excludeFromReports"),
      };
      void command(
        featureFormId
          ? { action: "transaction.update", id: featureFormId, transaction }
          : { action: "transaction.create", transaction },
      );
    },
    true,
  );
  document.addEventListener("click", (event) => {
    if (event.target.closest("button")?.id === "reset") {
      apply();
      render();
      toast("Saved workspace kept. Transient filters reset.");
    }
  });
  if(typeof featureTransactionRows==='function'){
    const beforeRows=featureTransactionRows;
    featureTransactionRows=(rows,checks=false)=>beforeRows(rows.map(row=>row.displayCategory?{...row,category:row.displayCategory}:row),checks);
  }
  const beforeRender = render;
  render = function () {
    beforeRender();
    if(page==='transactiondetail'){
      const selected=transactions.find(t=>t.id===transactionId),label=document.querySelector('#main .transaction-summary p');
      if(label&&selected?.displayCategory)label.textContent=selected.displayCategory;
    }
    if (page === "transactions") {
      const tools = $("#main .transaction-tools");
      tools.insertAdjacentHTML("beforebegin", period());
      const button = document.createElement("button");
      button.className = "filter-toggle";
      button.dataset.newTransaction = "";
      button.textContent = "+ Add transaction";
      tools.appendChild(button);
      const transfer = document.createElement("button");
      transfer.className = "filter-toggle";
      transfer.dataset.newTransfer = "";
      transfer.textContent = "Transfer";
      tools.appendChild(transfer);
      const statement = document.createElement("a");
      statement.href = "#statementplaceholder";
      statement.className = "filter-toggle";
      statement.textContent = "Import statement";
      tools.appendChild(statement);
      const note = $("#main .offline-info");
      if (note)
        note.textContent = `${transactions.length} saved transactions · ${sortBy === "date" ? "Newest first" : sortBy === "amount" ? "Largest amount first" : "Description A–Z"}`;
    }
    if (page === "transactiondetail") {
      const row = saved.find((t) => t.id === transactionId),
        note = $("#main > .offline-info");
      if (note)
        note.textContent = row?.affectsBalance
          ? "This entry contributes to its recorded account balance. Edits are saved transactionally."
          : "Historical entry: included in reports and budgets; not posted to the recorded balance.";
    }
    // Update text nodes only; replacing the parent textContent destroys links
    // and controls embedded in notices, including statement APR review.
    const updateNoticeText = node => {
      for (const child of node.childNodes || []) {
        if (child.nodeType === 3) child.nodeValue = child.nodeValue
          .replace(/sample records/g, "saved records")
          .replace(/sample transactions/g, "saved transactions")
          .replace(/sample month/g, "selected month")
          .replace(/sample spending/g, "saved spending");
        else updateNoticeText(child);
      }
    };
    for (const el of $("#main").querySelectorAll(".offline-info")) updateNoticeText(el);
  };
  window.veloquidLedgerMount = async () => {
    await refresh();
    await window.veloquidRecover("ledger", refresh);
  };
})();
