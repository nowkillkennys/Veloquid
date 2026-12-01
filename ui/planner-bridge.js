"use strict";
(() => {
  let version = 0,
    saved = [],
    selected = [],
    busy = false,
    pendingKey = "",
    pendingBody = "";
  const workspace = () => window.veloquidWorkspace;
  const storageKey = () => `veloquid-pending-planner:${workspace().owner}`;
  const uuid =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  function apply() {
    events = saved.map((event) => ({
      ...event,
      amount: Number(event.amountMinor) / 100,
    }));
    plannerAccounts = new Set(selected);
  }
  async function refresh() {
    const data = await workspace().request("/api/planner");
    window.veloquidAccountsHydrate(data.accounts);
    version = data.version;
    saved = data.events;
    selected = data.selectedAccounts;
    apply();
  }
  window.veloquidPlannerRefresh = refresh;
  function clearPending() {
    pendingKey = "";
    pendingBody = "";
    sessionStorage.removeItem(storageKey());
  }
  async function resolve() {
    if (!pendingKey) return false;
    const data = await workspace().request(
      "/api/accounts?command=" + pendingKey,
    );
    if (!data.receipt) return false;
    await refresh();
    clearPending();
    render();
    return true;
  }
  function error(message) {
    if (
      $("#feature-dialog").open &&
      ["prediction", "delete-prediction"].includes(featureFormType)
    )
      $("#feature-error").textContent = message;
    let el = $("#planner-settings-error");
    if (page === "plannersettings" && !el) {
      el = document.createElement("p");
      el.id = "planner-settings-error";
      el.className = "error-text";
      el.setAttribute("role", "alert");
      $("#planner-settings-form")?.appendChild(el);
    }
    if (el) el.textContent = message;
    toast(message);
  }
  async function command(input) {
    if (busy) return;
    busy = true;
    document.body.classList.add("planner-saving");
    try {
      await workspace().checkSession();
      if (pendingKey && (await resolve())) {
        error(
          "The earlier planner change was saved. Review your predictions before saving again.",
        );
        return;
      }
      const body = JSON.stringify({ ...input, version });
      if (pendingBody && pendingBody !== body)
        throw new Error(
          "Retry the original planner change or reload before changing its details.",
        );
      if (!pendingKey) {
        pendingKey = crypto.randomUUID();
        sessionStorage.setItem(storageKey(), pendingKey);
      }
      pendingBody = body;
      try {
        await workspace().request("/api/planner", {
          method: "POST",
          headers: { "Idempotency-Key": pendingKey },
          body,
        });
      } catch (e) {
        if (e.status === 400 || e.status === 404) pendingBody = "";
        else if (e.status === 409) {
          if (await resolve()) {
            error("The earlier change was saved. Review your saved planner.");
            return;
          }
          await refresh();
          clearPending();
          render();
        }
        throw e;
      }
      try {
        await refresh();
      } catch {
        throw new Error(
          "Planner changes saved. Reload to refresh them before saving again.",
        );
      }
      clearPending();
      if (
        $("#feature-dialog").open &&
        ["prediction", "delete-prediction"].includes(featureFormType)
      )
        $("#feature-dialog").close();
      if (input.action === "planner.selection") location.hash = "planner";
      else if (input.action !== "prediction.paid")
        location.hash = "predictions";
      render();
      toast(
        input.action === "prediction.paid"
          ? "Planner marker saved. No payment was made."
          : "Planner changes saved. Account balances were kept.",
      );
    } catch (e) {
      error(e.message || "Unable to save. Retry the same planner change.");
    } finally {
      busy = false;
      document.body.classList.remove("planner-saving");
    }
  }
  const dialogBeforePlanner = featureDialog;
  featureDialog = function (...args) {
    dialogBeforePlanner(...args);
    if (!["prediction", "delete-prediction"].includes(args[0])) return;
    const form = $("#feature-form");
    form.dataset.plannerVersion = String(version);
    form.dataset.plannerId = args[1];
    form.querySelector("button[type=submit]").textContent =
      args[0] === "delete-prediction"
        ? "Delete predictions"
        : "Save prediction";
    for (const field of form.querySelectorAll("input[type=date]"))
      field.min = "1900-01-01";
    for (const label of form.querySelectorAll("label"))
      if (label.textContent === "Number of sample occurrences")
        label.textContent = "Number of occurrences";
    for (const note of form.querySelectorAll(".offline-info"))
      note.textContent =
        args[0] === "delete-prediction"
          ? "Deletion is permanent. Transactions and account balances will be kept."
          : args[1]
            ? "Changes to a series move its saved dates by the same number of days. No payment is made."
            : "Up to 24 occurrences per series, with monthly dates clamped to the last valid day. Predictions do not post transactions or change balances.";
    if (!accounts.length) {
      const note = document.createElement("p");
      note.className = "offline-info";
      note.textContent =
        "Add an account from Accounts before saving a prediction.";
      $("#feature-fields").prepend(note);
    }
  };
  window.addEventListener(
    "submit",
    (event) => {
      const form = event.target;
      if (
        form.id === "feature-form" &&
        ["prediction", "delete-prediction"].includes(featureFormType)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (busy) return;
        if (form.dataset.plannerVersion !== String(version)) {
          error("Planner changed. Close and reopen this editor before saving.");
          return;
        }
        const data = new FormData(form),
          id = form.dataset.plannerId,
          scope = String(data.get("scope") || "one");
        if (featureFormType === "delete-prediction") {
          void command({ action: "prediction.remove", id, scope });
          return;
        }
        const raw = String(data.get("amount") || ""),
          direction = String(data.get("direction"));
        if (
          !["-1", "1"].includes(direction) ||
          !/^\d+(\.\d{1,2})?$/.test(raw)
        ) {
          error("Enter a positive GBP amount with at most two decimal places.");
          return;
        }
        const details = {
          name: String(data.get("name") || "").trim(),
          amount: (direction === "-1" ? "-" : "") + raw,
          date: String(data.get("date")),
          account: String(data.get("account") || ""),
        };
        if (id)
          void command({ action: "prediction.update", id, scope, details });
        else
          void command({
            action: "prediction.create",
            details: {
              ...details,
              frequency: String(data.get("frequency")),
              interval: Number(data.get("interval")),
              count: Number(data.get("count")),
              weekdays: data.getAll("weekday").map(Number),
              end: String(data.get("series-end") || ""),
            },
          });
      } else if (form.id === "planner-settings-form") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (busy) return;
        if (form.dataset.plannerVersion !== String(version)) {
          error("Planner changed. Reload before saving account selections.");
          return;
        }
        void command({
          action: "planner.selection",
          accounts: new FormData(form).getAll("account").map(String),
        });
      }
    },
    true,
  );
  window.addEventListener(
    "click",
    (event) => {
      const button = event.target.closest("button");
      if (!button?.hasAttribute("data-paid")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const row = saved.find((row) => row.id === button.dataset.paid);
      if (row)
        void command({
          action: "prediction.paid",
          id: row.id,
          paid: !row.paid,
        });
    },
    true,
  );
  document.addEventListener("click", (event) => {
    if (event.target.closest("button")?.id === "reset") {
      apply();
      render();
      toast(
        "Demo examples reset. Saved accounts, profile, tags, budgets and planner were kept.",
      );
    }
  });
  const renderBeforePlanner = render;
  render = function () {
    renderBeforePlanner();
    if (
      [
        "planner",
        "predictions",
        "plannersettings",
        "predictionoptions",
        "existingprediction",
      ].includes(page)
    ) {
      const note = document.createElement("p");
      note.className = "offline-info";
      note.textContent =
        "Predictions, series, paid markers and account selections are saved. No transactions are posted and no payments are made. The chart remains illustrative; totals include all unpaid selected occurrences.";
      $("#main").prepend(note);
      if (page === "plannersettings") {
        const form = $("#planner-settings-form");
        form.dataset.plannerVersion = String(version);
        form.querySelector("button").textContent = "Save account selection";
      }
      if (page === "predictions")
        for (const button of document.querySelectorAll("[data-edit-event]")) {
          const row = saved.find((row) => row.id === button.dataset.editEvent);
          if (row && !row.account) {
            const note = document.createElement("small");
            note.textContent =
              "Account removed — edit to assign another account";
            button.appendChild(note);
          }
        }
      if (page === "planner") {
        const original = [...$("#main").querySelectorAll(".offline-info")].find(
          (el) => el.textContent.startsWith("Illustrative chart."),
        );
        if (original)
          original.textContent =
            "Illustrative chart. Totals include all unpaid saved occurrences for selected accounts, not a calculated chart date range.";
      }
    }
  };
  window.veloquidPlannerMount = async () => {
    pendingKey = sessionStorage.getItem(storageKey()) || "";
    if (pendingKey && !uuid.test(pendingKey)) clearPending();
    await refresh();
    if (pendingKey) await resolve();
  };
})();
