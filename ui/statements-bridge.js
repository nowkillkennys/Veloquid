"use strict";
(() => {
  let statementVersion = 0,
    history = [];
  async function refreshHistory() {
    const data = await window.veloquidWorkspace.request("/api/statements");
    statementVersion = data.version;
    history = data.statements;
  }
  let extracted = null,
    csv = "Date,Description,Amount,Notes\n",
    review = [],
    fileName = "",
    busy = false,
    balancePrefill = null; // AI figures only land in the balance form after "Use these figures"
  function parser(text) {
    const lines = [];
    let row = [],
      field = "",
      quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') {
        if (quoted && text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = !quoted;
      } else if (ch === "," && !quoted) {
        row.push(field);
        field = "";
      } else if ((ch === "\n" || ch === "\r") && !quoted) {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field);
        if (row.some((value) => value.trim())) lines.push(row);
        row = [];
        field = "";
      } else field += ch;
      if (lines.length > 201) throw new Error("Review up to 200 rows at once.");
    }
    if (quoted) throw new Error("A CSV quotation is not closed.");
    row.push(field);
    if (row.some((value) => value.trim())) lines.push(row);
    if (lines.length < 2)
      throw new Error(
        "Add at least one transaction row under Date,Description,Amount,Notes.",
      );
    if (lines.length > 201) throw new Error("Review up to 200 rows at once.");
    const header = lines.shift().map((value) => value.trim().toLowerCase());
    if (
      header[0] !== "date" ||
      !["description", "name"].includes(header[1]) ||
      header[2] !== "amount" ||
      header.length > 4
    )
      throw new Error(
        "Use columns Date,Description,Amount and optional Notes.",
      );
    return lines.map((row, i) => {
      if (row.length < 3 || row.length > 4)
        throw new Error(`Check CSV row ${i + 2}.`);
      let date = row[0].trim();
      if (/^\d{2}\/\d{2}\/\d{4}$/.test(date))
        date = date.slice(6) + "-" + date.slice(3, 5) + "-" + date.slice(0, 2);
      const amount = row[2].trim().replace(/^£/, "");
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date + "T12:00:00Z")) ||
        new Date(date + "T12:00:00Z").toISOString().slice(0, 10) !== date ||
        !row[1].trim() ||
        !/^\-?(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(amount)
      )
        throw new Error(
          `Check date, description and signed decimal amount on row ${i + 2}.`,
        );
      return { name: row[1].trim(), date, amount, notes: row[3]?.trim() || "" };
    });
  }
  function candidate(name) {
    return extracted?.candidates?.[name]?.confidence === "high"
      ? extracted.candidates[name].value || ""
      : "";
  }
  const needsOcrReview = () => (extracted?.extraction?.ocrPages?.length || 0) > 0;
  function ocrConfirmation() {
    return needsOcrReview() ? '<label class="check-row"><input type="checkbox" name="ocrConfirmed" required> I checked every OCR-derived figure against the original PDF.</label>' : '';
  }
  function extractionReview() {
    if (!extracted) return '';
    const labels = { amount: 'Closing balance (£)', observed_on: 'Statement date', minimum_payment: 'Minimum payment (£)', credit_limit: 'Credit limit (£)', payment_due_date: 'Payment due date', fees: 'Fees (£)', current_apr: 'APR (%)' };
    const rows = Object.entries(extracted.candidates || {}).filter(([, value]) => value.value != null);
    return `<section aria-label="Suggested statement figures"><h3>Suggested figures — check against the original</h3>${needsOcrReview() ? `<p class="offline-info" role="status">Local OCR was used on page${extracted.extraction.ocrPages.length === 1 ? '' : 's'} ${extracted.extraction.ocrPages.join(', ')}. Enter the checked figures below; OCR suggestions are not filled into the save form.</p>` : ''}${(extracted.extraction?.warnings || []).map(warning => `<p class="offline-info">${esc(warning)}</p>`).join('')}${rows.map(([key, value]) => `<div class="detail-line"><span>${esc(labels[key] || key)}<br><small>${value.confidence === 'high' ? 'Text match — verify' : 'Needs review'} · page ${[...new Set((value.provenance || []).map(item => item.page))].join(', ')}</small></span><strong>${esc(value.value)}</strong></div>`).join('') || '<p>No reliable labelled figures were found. Enter the figures manually.</p>'}<p class="offline-info">Nothing is saved until you confirm. For repayment scenarios, review any suggested APR in <a href="#insights">Money insights</a>.</p></section>`;
  }
  const AI_LABEL = "✦ AI suggestion — check against your statement";
  const DEBT_KINDS = ["credit_card", "catalogue", "loan", "mortgage"];
  const aiOk = () => extracted?.ai?.status === "ok" ? extracted.ai.suggestions : null;
  const csvCell = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  function aiReview() {
    const ai = extracted?.ai;
    if (!ai || ai.status === "off") return "";
    if (ai.status === "skipped") return `<p class="offline-info" role="status">AI reading skipped: ${esc(ai.reason)}</p>`;
    if (ai.status === "failed") return '<p class="offline-info" role="status">AI could not read this statement right now. The local extraction above is unaffected.</p>';
    const s = ai.suggestions, c = s.closing;
    const lines = [["Closing date", c.date], ["Closing balance / amount owed (£)", c.balance], ["Credit limit (£)", c.limit], ["Minimum payment (£)", c.minimumPayment], ["Payment due date", c.dueDate]].filter(([, v]) => v != null);
    const debts = accounts.filter((a) => DEBT_KINDS.includes(a.serverKind));
    return `<section aria-label="AI suggestions" data-stmt-ai-panel><h3>${AI_LABEL}</h3><p class="offline-info">${ai.mode === "text" ? "This PDF is protected, so only the locally extracted text was sent to AI, never the file or password." : "The PDF was sent to AI to read."} Suggestions are never saved automatically: they only fill the forms below, which you check and confirm.</p>`
      + (lines.length ? `<h4>Statement figures</h4>${lines.map(([k, v]) => `<div class="detail-line"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join("")}<button type="button" class="source-action" data-stmt-ai-use="balance">Use these figures in the balance form</button>` : "<p>No statement figures were found.</p>")
      + (s.transactions.length ? `<h4>${s.transactions.length} transaction row${s.transactions.length === 1 ? "" : "s"}</h4><p class="offline-info">${esc(s.transactions.slice(0, 3).map((t) => `${t.date} ${t.description} ${t.amount}`).join(" · "))}${s.transactions.length > 3 ? " …" : ""}</p><button type="button" class="source-action" data-stmt-ai-use="rows">Put these rows in the CSV draft</button>` : "")
      + (s.rates.length ? `<h4>Rates &amp; fees</h4>${s.rates.map((r) => `<div class="detail-line"><span>${esc(r.kind.replace("_", " "))}${r.label ? " · " + esc(r.label) : ""}</span><strong>${r.annualRateBps != null ? (r.annualRateBps / 100).toFixed(2) + "% APR" : ""}${r.promoRateBps != null ? " · promo " + (r.promoRateBps / 100).toFixed(2) + "% to " + esc(r.promoEndsOn) : ""}${r.feeBps != null ? " · fee " + (r.feeBps / 100).toFixed(2) + "%" : ""}</strong></div>`).join("")}${debts.length ? `<label for="stmt-ai-rates-account">Account for these rates</label><select id="stmt-ai-rates-account">${debts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select><button type="button" class="source-action" data-stmt-ai-use="rates">Apply to account rates (opens the rates sheet to review)</button>` : '<p class="offline-info">Add a credit account to apply rates.</p>'}` : "")
      + "</section>";
  }
  function feedback(message) {
    const node = $("#statement-message");
    if (node) node.textContent = message;
    toast(message);
  }
  featurePages.statementplaceholder = function () {
    return `<div class="detail-content"><h2>Import a statement</h2><p class="offline-info">PDFs are extracted locally in an isolated worker. Nothing goes to a bank. If automatic AI is on (Settings, Insights &amp; AI), the PDF, or for a password-protected PDF only its locally extracted text, is also sent to Google Gemini to suggest figures; suggestions are never saved without your review. Files are temporary; review and confirm every saved change.</p><label for="statement-password">PDF password (if required)</label><input id="statement-password" type="password" autocomplete="off" maxlength="256" aria-describedby="statement-password-help" ${busy ? "disabled" : ""}><p id="statement-password-help" class="offline-info">Enter the PDF password before choosing the file. It is used only to unlock this upload locally, then cleared. Text PDFs: up to 50 pages; OCR: up to 10 pages. If figures are missing, select OCR for all pages and choose the file again.</p><label class="check-row"><input id="statement-force-ocr" type="checkbox" ${busy ? "disabled" : ""}> Use OCR for all pages (for scanned or partly scanned PDFs)</label><label for="statement-file">PDF or CSV (up to 5 MiB)</label><input id="statement-file" type="file" accept="application/pdf,text/csv,.csv,.pdf" ${busy ? "disabled" : ""}><p id="statement-message" role="status">${fileName ? esc(fileName) : ""}</p>${extracted ? `<details><summary>Extracted PDF text — review against your statement</summary><textarea readonly rows="12">${esc(extracted.text)}</textarea></details><p class="offline-info">PDF layouts differ. Automatic balance candidates can be missing or ambiguous. For transaction history, enter or paste reviewed CSV rows below; PDF transaction tables are not automatically posted.</p>` : ""}${extractionReview()}${aiReview()}<form id="statement-balance-form"><h3>Record a reviewed statement balance</h3><label>Existing account</label><select name="account" required><option value="">Choose an account</option>${accountOptions("")}</select><label>Statement closing date</label><input name="asOf" type="date" min="1900-01-01" max="${new Date().toISOString().slice(0, 10)}" required value="${esc(balancePrefill?.date || candidate("observed_on") || (needsOcrReview() ? "" : new Date().toISOString().slice(0, 10)))}"><label>Closing balance / amount owed (£)</label><input name="balance" type="number" step="0.01" required value="${esc(balancePrefill?.balance ?? candidate("amount"))}"><label>Credit limit or overdraft (£), optional (blank keeps existing value)</label><input name="limit" type="number" min="0" step="0.01" value="${esc(balancePrefill?.limit ?? candidate("credit_limit"))}"><label>Minimum payment (£), optional (blank keeps existing value)</label><input name="payment" type="number" min="0" step="0.01" value="${esc(balancePrefill?.payment ?? candidate("minimum_payment"))}"><label>Payment due date, optional (blank keeps existing value)</label><input name="due" type="date" value="${esc(balancePrefill?.due || candidate("payment_due_date"))}"><label class="check-row"><input type="checkbox" name="confirmed" required> I checked these figures against the statement and want to save this reviewed statement.</label><label class="check-row"><input type="checkbox" name="applyCurrent"> Also rebase the recorded balance from this closing figure, keeping posted transactions dated after the closing date</label><p class="offline-info">For debts, positive means owed; negative means credit. The default is history only. Rebasing uses an end-of-day closing figure, adds later posted transactions, and does not make a payment. Blank optional fields keep current account metadata.</p>${ocrConfirmation()}<button class="source-action">Save reviewed balance</button></form><h3>Import reviewed transaction history</h3><p>Use Date,Description,Amount,Notes. Dates may be YYYY-MM-DD or DD/MM/YYYY; amounts are signed decimals (negative for outgoing).</p><form id="statement-csv-form"><textarea name="csv" rows="8" maxlength="60000" aria-label="Reviewed CSV">${esc(csv)}</textarea><button class="source-action">Preview rows</button></form>${review.length ? `<form id="statement-import-form"><label>Account</label><select name="account" required>${accountOptions("")}</select><label>Initial tag</label><select name="tagId">${tagItems.map((t) => `<option value="${t.id}" ${t.id === "uncategorised" ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select><div class="statement-review">${review.map((row, i) => `<label class="check-row"><input type="checkbox" name="row" value="${i}" checked><span>${esc(row.date)} · ${esc(row.name)} · ${esc(row.amount)}</span></label><label class="check-row"><input type="checkbox" name="excluded" value="${i}"> This row is an internal movement; exclude it from spending/income reports</label>`).join("")}</div><label class="check-row"><input type="checkbox" name="confirmed" required> I reviewed the selected rows. Import history without changing account balances.</label><p class="offline-info">Matching saved entries are blocked for duplicate review. At most 200 rows per import; 1,000 saved transactions per workspace.</p>${ocrConfirmation()}<button class="source-action">Import selected history</button></form>` : ""}</div>`;
  };
  window.addEventListener(
    "change",
    (event) => {
      if (event.target.id !== "statement-file") return;
      event.stopImmediatePropagation();
      const file = event.target.files?.[0];
      if (!file || busy) return;
      const owner = window.veloquidWorkspace.owner;
      const selectedName = file.name;
      const passwordField = $("#statement-password"), password = String(passwordField?.value || ""), forceOcr = $("#statement-force-ocr")?.checked === true;
      if (passwordField) passwordField.value = "";
      // Never associate a new filename with an earlier file's candidates/rows.
      extracted = null;
      balancePrefill = null;
      window.veloquidOfferAprSuggestion?.(null);
      window.veloquidOfferRatesProposal?.(null);
      review = [];
      csv = "Date,Description,Amount,Notes\n";
      fileName = selectedName;
      busy = true;
      render();
      void (async () => {
        let success = false, failure = "";
        try {
          if (file.size > 5 * 1024 * 1024) throw new Error("Use a file up to 5 MiB.");
          let nextCsv = "Date,Description,Amount,Notes\n", nextReview = [], nextExtracted = null;
          if (/\.csv$/i.test(selectedName)) {
            nextCsv = await file.text();
            nextReview = parser(nextCsv);
          } else {
            await window.veloquidWorkspace.checkSession();
            if (window.veloquidWorkspace.owner !== owner) return;
            const upload = new FormData();
            upload.append("file", file);
            upload.append("password", password);
            upload.append("forceOcr", String(forceOcr));
            nextExtracted = await window.veloquidWorkspace.request("/api/statements/extract", {
              method: "POST",
              body: upload,
              signal: AbortSignal.timeout(80000),
            });
          }
          if (window.veloquidWorkspace.owner !== owner) return;
          // Publish filename and preview together only after the complete read succeeds.
          csv = nextCsv;
          review = nextReview;
          extracted = nextExtracted;
          const apr = extracted?.candidates?.current_apr, aiApr = aiOk()?.purchaseApr;
          window.veloquidOfferAprSuggestion?.(apr?.value != null ? {
            value: apr.value, source: 'User-reviewed imported statement',
            page: apr.provenance?.[0]?.page, date: extracted?.candidates?.observed_on?.value || undefined,
          } : aiApr ? { value: aiApr, source: AI_LABEL, date: aiOk().closing.date || undefined } : null);
          fileName = selectedName;
          success = true;
        } catch (error) {
          if (window.veloquidWorkspace.owner !== owner) return;
          extracted = null;
          review = [];
          csv = "Date,Description,Amount,Notes\n";
          fileName = "";
          failure = error.message || "Unable to read this file. Choose it again to retry.";
        } finally {
          busy = false;
          if (window.veloquidWorkspace.owner === owner && document.querySelector(".complete-ui #main")) {
            render();
            feedback(success ? "File read locally. Review before saving." : failure || "File read stopped. Select the file again.");
          }
        }
      })();
    },
    true,
  );
  window.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("[data-stmt-ai-use]") : null;
    const s = aiOk();
    if (!button || !s || busy) return;
    event.preventDefault();
    const use = button.getAttribute("data-stmt-ai-use");
    if (use === "balance") {
      const c = s.closing;
      balancePrefill = { date: c.date || "", balance: c.balance ?? undefined, limit: c.limit ?? undefined, payment: c.minimumPayment ?? undefined, due: c.dueDate || "" };
      render();
      feedback("AI figures filled in. Check them against the statement before saving.");
    } else if (use === "rows") {
      const header = "Date,Description,Amount,Notes\n", typed = csv.trim() !== header.trim() && csv.trim() !== "";
      const aiRows = s.transactions.map((t) => [t.date, csvCell(t.description), t.amount, ""].join(",")).join("\n") + "\n";
      // Never overwrite what the user typed: append below it instead.
      csv = typed ? csv.replace(/\s*$/, "\n") + aiRows : header + aiRows;
      review = [];
      render();
      feedback(typed ? "AI rows added below your existing CSV rows. Check them, then choose Preview rows." : "AI rows put in the CSV draft. Check them, then choose Preview rows.");
    } else if (use === "rates") {
      const id = document.getElementById("stmt-ai-rates-account")?.value;
      const ok = id && window.veloquidOfferRatesProposal?.({ accountId: id, rates: s.rates, source: "AI reading of imported statement" });
      if (!ok) { feedback("These rates could not be prepared. Enter them manually."); return; }
      const u = new URL(location.href);
      u.searchParams.set("account", id);
      u.hash = "accountdetail";
      history.pushState(null, "", u);
      dispatchEvent(new HashChangeEvent("hashchange"));
    }
  });
  window.addEventListener("input", (event) => {
    if (!(event.target instanceof HTMLTextAreaElement) || event.target.name !== "csv" ||
        event.target.closest("form")?.id !== "statement-csv-form") return;
    csv = event.target.value;
    const hadPreview = review.length > 0;
    review = [];
    document.getElementById("statement-import-form")?.remove();
    if (hadPreview) {
      const message = document.getElementById("statement-message");
      if (message) message.textContent = "CSV changed. Preview the edited rows again before importing.";
    }
  });
  window.addEventListener(
    "submit",
    (event) => {
      if (
        ![
          "statement-csv-form",
          "statement-import-form",
          "statement-balance-form",
        ].includes(event.target.id)
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (busy) {
        feedback("Wait for the selected file to finish loading before reviewing or saving.");
        return;
      }
      const form = event.target,
        data = new FormData(form);
      if (form.id === "statement-csv-form") {
        csv = String(data.get("csv") || "");
        review = [];
        try {
          const nextReview = parser(csv);
          review = nextReview;
          render();
        } catch (error) {
          render();
          feedback(error.message);
        }
        return;
      }
      if (!data.has("confirmed")) {
        feedback("Review and confirm the details before saving.");
        return;
      }
      if (needsOcrReview() && !data.has("ocrConfirmed")) {
        feedback("Check every OCR-derived figure against the original PDF and confirm before saving.");
        return;
      }
      if (form.id === "statement-import-form") {
        const rows = data
          .getAll("row")
          .map(Number)
          .map((i) => ({
            ...review[i],
            excludeFromReports: data.getAll("excluded").map(Number).includes(i),
          }))
          .filter(Boolean)
          .map((row) => ({
            ...row,
            account: String(data.get("account")),
            tagId: String(data.get("tagId")),
            affectsBalance: false,
          }));
        void window
          .veloquidLedgerCommand({
            action: "transaction.import",
            transactions: rows,
            source: fileName.slice(0, 64),
          })
          .then((done) => {
            if (done) {
              review = [];
              csv = "Date,Description,Amount,Notes\n";
              render();
              feedback("History imported. Account balances were kept.");
            }
          });
        return;
      }
      const account = accounts.find((a) => a.id === data.get("account"));
      if (!account) {
        feedback("Choose an existing account.");
        return;
      }
      const body = {
        version: statementVersion,
        account: account.id,
        accountVersion: account.version,
        ledgerVersion: window.veloquidLedgerVersion(),
        asOf: String(data.get("asOf")),
        balance: String(data.get("balance")),
        limit: String(data.get("limit") || ""),
        payment: String(data.get("payment") || ""),
        due: String(data.get("due") || ""),
        source: fileName.slice(0, 120),
        applyCurrent: data.has("applyCurrent"),
      };
      const refresh = async () => {
        await refreshHistory();
        await window.veloquidLedgerRefresh();
      };
      void window
        .veloquidConnectedCommand(
          "statement-review",
          "/api/statements",
          body,
          refresh,
        )
        .then((done) => {
          render();
          if (done)
            feedback(
              "Reviewed statement saved. History import remains a separate reviewed action.",
            );
        })
        .catch((e) => feedback(e.message));
    },
    true,
  );
  const beforeRender = render;
  render = function () {
    beforeRender();
    if (page === "statementplaceholder" && history.length) {
      const list = document.createElement("section");
      list.className = "detail-content";
      list.innerHTML =
        "<h3>Reviewed statements</h3>" +
        history
          .slice()
          .reverse()
          .map(
            (row) =>
              `<div class="detail-line"><span>${esc(row.accountName)} · ${esc(row.asOf)}<small>${esc(row.source)} · ${row.applied ? "Balance anchor applied" : "History only"}</small></span><strong>${money(Number(row.balanceMinor) / 100)}</strong></div>`,
          )
          .join("");
      $("#main").appendChild(list);
    }
  };
  window.veloquidStatementsMount = async () => {
    await refreshHistory();
    await window.veloquidRecover("statement-review", async () => {
      await refreshHistory();
      await window.veloquidLedgerRefresh();
    });
  };
})();
