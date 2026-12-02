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
    busy = false;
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
    return `<section aria-label="Suggested statement figures"><h3>Suggested figures — check against the original</h3>${needsOcrReview() ? `<p class="offline-info" role="status">Local OCR was used on page${extracted.extraction.ocrPages.length === 1 ? '' : 's'} ${extracted.extraction.ocrPages.join(', ')}. Enter the checked figures below; OCR suggestions are not filled into the save form.</p>` : ''}${(extracted.extraction?.warnings || []).map(warning => `<p class="offline-info">${esc(warning)}</p>`).join('')}${rows.map(([key, value]) => `<div class="detail-line"><span>${esc(labels[key] || key)}<br><small>${value.confidence === 'high' ? 'Text match — verify' : 'Needs review'} · page ${[...new Set((value.provenance || []).map(item => item.page))].join(', ')}</small></span><strong>${esc(value.value)}</strong></div>`).join('') || '<p>No reliable labelled figures were found. Enter the figures manually.</p>'}<p class="offline-info">Nothing is saved until you confirm. For repayment scenarios, review any suggested APR in <a href="#insights">Money insights</a>; no PDF is sent to AI.</p></section>`;
  }
  function feedback(message) {
    const node = $("#statement-message");
    if (node) node.textContent = message;
    toast(message);
  }
  featurePages.statementplaceholder = function () {
    return `<div class="detail-content"><h2>Import a statement</h2><p class="offline-info">PDFs are extracted locally in an isolated worker. No file or extracted text goes to AI or a bank. Files are temporary; review and confirm every saved change.</p><label for="statement-password">PDF password (if required)</label><input id="statement-password" type="password" autocomplete="off" maxlength="256" aria-describedby="statement-password-help" ${busy ? "disabled" : ""}><p id="statement-password-help" class="offline-info">Enter the PDF password before choosing the file. It is used only to unlock this upload locally, then cleared. Text PDFs: up to 50 pages; OCR: up to 10 pages. If figures are missing, select OCR for all pages and choose the file again.</p><label class="check-row"><input id="statement-force-ocr" type="checkbox" ${busy ? "disabled" : ""}> Use OCR for all pages (for scanned or partly scanned PDFs)</label><label for="statement-file">PDF or CSV (up to 5 MiB)</label><input id="statement-file" type="file" accept="application/pdf,text/csv,.csv,.pdf" ${busy ? "disabled" : ""}><p id="statement-message" role="status">${fileName ? esc(fileName) : ""}</p>${extracted ? `<details><summary>Extracted PDF text — review against your statement</summary><textarea readonly rows="12">${esc(extracted.text)}</textarea></details><p class="offline-info">PDF layouts differ. Automatic balance candidates can be missing or ambiguous. For transaction history, enter or paste reviewed CSV rows below; PDF transaction tables are not automatically posted.</p>` : ""}${extractionReview()}<form id="statement-balance-form"><h3>Record a reviewed statement balance</h3><label>Existing account</label><select name="account" required><option value="">Choose an account</option>${accountOptions("")}</select><label>Statement closing date</label><input name="asOf" type="date" min="1900-01-01" max="${new Date().toISOString().slice(0, 10)}" required value="${esc(candidate("observed_on") || (needsOcrReview() ? "" : new Date().toISOString().slice(0, 10)))}"><label>Closing balance / amount owed (£)</label><input name="balance" type="number" step="0.01" required value="${esc(candidate("amount"))}"><label>Credit limit or overdraft (£), optional (blank keeps existing value)</label><input name="limit" type="number" min="0" step="0.01" value="${esc(candidate("credit_limit"))}"><label>Minimum payment (£), optional (blank keeps existing value)</label><input name="payment" type="number" min="0" step="0.01" value="${esc(candidate("minimum_payment"))}"><label>Payment due date, optional (blank keeps existing value)</label><input name="due" type="date" value="${esc(candidate("payment_due_date"))}"><label class="check-row"><input type="checkbox" name="confirmed" required> I checked these figures against the statement and want to save this reviewed statement.</label><label class="check-row"><input type="checkbox" name="applyCurrent"> Also rebase the recorded balance from this closing figure, keeping posted transactions dated after the closing date</label><p class="offline-info">For debts, positive means owed; negative means credit. The default is history only. Rebasing uses an end-of-day closing figure, adds later posted transactions, and does not make a payment. Blank optional fields keep current account metadata.</p>${ocrConfirmation()}<button class="source-action">Save reviewed balance</button></form><h3>Import reviewed transaction history</h3><p>Use Date,Description,Amount,Notes. Dates may be YYYY-MM-DD or DD/MM/YYYY; amounts are signed decimals (negative for outgoing).</p><form id="statement-csv-form"><textarea name="csv" rows="8" maxlength="60000" aria-label="Reviewed CSV">${esc(csv)}</textarea><button class="source-action">Preview rows</button></form>${review.length ? `<form id="statement-import-form"><label>Account</label><select name="account" required>${accountOptions("")}</select><label>Initial tag</label><select name="tagId">${tagItems.map((t) => `<option value="${t.id}" ${t.id === "uncategorised" ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select><div class="statement-review">${review.map((row, i) => `<label class="check-row"><input type="checkbox" name="row" value="${i}" checked><span>${esc(row.date)} · ${esc(row.name)} · ${esc(row.amount)}</span></label><label class="check-row"><input type="checkbox" name="excluded" value="${i}"> This row is an internal movement; exclude it from spending/income reports</label>`).join("")}</div><label class="check-row"><input type="checkbox" name="confirmed" required> I reviewed the selected rows. Import history without changing account balances.</label><p class="offline-info">Matching saved entries are blocked for duplicate review. At most 200 rows per import; 1,000 saved transactions per workspace.</p>${ocrConfirmation()}<button class="source-action">Import selected history</button></form>` : ""}</div>`;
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
      window.veloquidOfferAprSuggestion?.(null);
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
          const apr = extracted?.candidates?.current_apr;
          window.veloquidOfferAprSuggestion?.(apr?.value != null ? {
            value: apr.value, source: 'User-reviewed imported statement',
            page: apr.provenance?.[0]?.page, date: extracted?.candidates?.observed_on?.value || undefined,
          } : null);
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
