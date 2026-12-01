"use strict";
(() => {
  let version = 0,
    saved = [],
    duration = "Monthly",
    start = new Date().toISOString().slice(0, 7) + "-01",
    busy = false,
    pendingKey = "",
    pendingBody = "";
  const workspace = () => window.veloquidWorkspace;
  const storageKey = () => `veloquid-pending-budgets:${workspace().owner}`;
  const uuid =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const decimal = (minor) => {
    const value = BigInt(minor);
    return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
  };
  function apply() {
    budgets = saved.map((row) => ({
      id: row.id,
      name: row.name,
      limit: Number(row.limitMinor) / 100,
      color: row.color,
      tags: row.tagIds.map(
        (id) => tagItems.find((t) => t.id === id)?.name || "Unavailable tag",
      ),
    }));
    budgetDuration = duration;
    budgetStart = start;
  }
  async function refresh() {
    const data = await workspace().request("/api/budgets");
    window.veloquidTagsHydrate(data.tagSet);
    version = data.version;
    saved = data.budgets;
    duration = data.duration;
    start = data.start;
    apply();
  }
  window.veloquidBudgetsRefresh = refresh;
  const snapshot = () =>
    saved.map((row) => ({
      id: row.id,
      name: row.name,
      limit: decimal(row.limitMinor),
      color: row.color,
      tagIds: [...row.tagIds],
    }));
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
    if ($("#feature-dialog").open && featureFormType === "budget")
      $("#feature-error").textContent = message;
    let el = $("#budget-settings-error");
    if (page === "budgetsettings" && !el) {
      el = document.createElement("p");
      el.id = "budget-settings-error";
      el.className = "error-text";
      el.setAttribute("role", "alert");
      $("#budget-settings-form")?.appendChild(el);
    }
    if (el) el.textContent = message;
    toast(message);
  }
  async function save(rows, newDuration = duration, newStart = start) {
    if (busy) return;
    busy = true;
    document.body.classList.add("budgets-saving");
    try {
      await workspace().checkSession();
      if (pendingKey && (await resolve())) {
        error(
          "The earlier budget change was saved. Review your budgets before saving again.",
        );
        return;
      }
      const body = JSON.stringify({
        version,
        budgets: rows,
        duration: newDuration,
        start: newStart,
      });
      if (pendingBody && pendingBody !== body)
        throw new Error(
          "Retry the original budget change or reload before changing its details.",
        );
      if (!pendingKey) {
        pendingKey = crypto.randomUUID();
        sessionStorage.setItem(storageKey(), pendingKey);
      }
      pendingBody = body;
      try {
        await workspace().request("/api/budgets", {
          method: "POST",
          headers: { "Idempotency-Key": pendingKey },
          body,
        });
      } catch (e) {
        if (e.status === 400 || e.status === 413) pendingBody = "";
        else if (e.status === 409) {
          if (await resolve()) {
            error("The earlier change was saved. Review your saved budgets.");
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
          "Budgets saved. Reload to refresh them before saving again.",
        );
      }
      clearPending();
      if ($("#feature-dialog").open && featureFormType === "budget")
        $("#feature-dialog").close();
      location.hash = "budgets";
      render();
      toast(
        "Budget targets and settings saved. Spending uses saved outgoing transactions.",
      );
    } catch (e) {
      error(e.message || "Unable to save. Retry the same budget change.");
    } finally {
      busy = false;
      document.body.classList.remove("budgets-saving");
    }
  }
  const dialogBeforeBudgets = featureDialog;
  featureDialog = function (...args) {
    dialogBeforeBudgets(...args);
    if (args[0] !== "budget") return;
    const form = $("#feature-form"),
      existing = args[1] === "" ? null : saved[Number(args[1])];
    form.dataset.budgetId = existing?.id || crypto.randomUUID();
    form.dataset.budgetVersion = String(version);
    form.querySelector("button[type=submit]").textContent = "Save budget";
  };
  window.addEventListener(
    "submit",
    (event) => {
      const form = event.target;
      if (form.id === "feature-form" && featureFormType === "budget") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (busy) return;
        if (form.dataset.budgetVersion !== String(version)) {
          error("Budgets changed. Close and reopen this editor before saving.");
          return;
        }
        const data = new FormData(form),
          chosen = data.getAll("tag").map(String),
          rows = snapshot(),
          id = form.dataset.budgetId,
          existing = rows.find((row) => row.id === id);
        const tagIds = chosen.map(
          (name) => tagItems.find((t) => t.name === name)?.id,
        );
        if (!chosen.length || tagIds.some((id) => !id)) {
          error("Choose at least one available tag.");
          return;
        }
        const row = {
          id,
          name: String(data.get("name") || "").trim(),
          limit: String(data.get("limit") || ""),
          color: existing?.color || "#ffc800",
          tagIds,
        };
        const index = rows.findIndex((row) => row.id === id);
        if (index < 0) rows.push(row);
        else rows[index] = row;
        void save(rows);
      } else if (form.id === "budget-settings-form") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (busy) return;
        if (form.dataset.budgetVersion !== String(version)) {
          error("Budgets changed. Reload before saving these settings.");
          return;
        }
        const data = new FormData(form);
        void save(
          snapshot(),
          String(data.get("duration")),
          String(data.get("start")),
        );
      }
    },
    true,
  );
  window.addEventListener(
    "click",
    (event) => {
      const button = event.target.closest("button");
      if (!button?.hasAttribute("data-delete-budget")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (busy) return;
      const row = saved[Number(button.dataset.deleteBudget)];
      if (!row) return;
      if (
        !confirm(
          "Permanently delete this saved budget? Transactions and account balances will be kept.",
        )
      )
        return;
      void save(snapshot().filter((b) => b.id !== row.id));
    },
    true,
  );
  document.addEventListener("click", (event) => {
    if (event.target.closest("button")?.id === "reset") {
      apply();
      render();
      toast(
        "Demo examples reset. Saved accounts, profile, custom tags and budgets were kept.",
      );
    }
  });
  const renderBeforeBudgets = render;
  render = function () {
    renderBeforeBudgets();
    if (
      [
        "budgets",
        "budgetdetail",
        "budgetsettings",
        "budgetoptions",
        "presetbudgets",
      ].includes(page)
    ) {
      const note = document.createElement("p");
      note.className = "offline-info";
      note.textContent =
        "Budget targets and tag selections are saved (up to 20 budgets). Spending uses demo transactions for the selected report month; period controls do not recalculate history.";
      $("#main").prepend(note);
      if (page === "budgets" && !saved.length) {
        const empty = document.createElement("p");
        empty.className = "empty";
        empty.textContent =
          "No saved budgets yet. Use + to choose a preset or create a budget.";
        $("#main").appendChild(empty);
      }
      if (page === "budgetdetail" && budgets[budgetIndex]?.tags.length === 0) {
        const empty = document.createElement("p");
        empty.className = "offline-info";
        empty.textContent =
          "No tags are tracked in this budget. Edit it to choose tags.";
        $("#main").appendChild(empty);
      }
    }
    if (page === "budgetsettings") {
      const form = $("#budget-settings-form");
      form.dataset.budgetVersion = String(version);
      form.querySelector("button").textContent = "Save settings";
    }
  };
  window.veloquidBudgetsMount = async () => {
    pendingKey = sessionStorage.getItem(storageKey()) || "";
    if (pendingKey && !uuid.test(pendingKey)) clearPending();
    await refresh();
    if (pendingKey) await resolve();
  };
})();
