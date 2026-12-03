"use strict";
(() => {
  let version = 0,
    saved = null;
  const defaultCatalogue = structuredClone(flowCatalogue);
  const todayMonth = () => new Date().toISOString().slice(0, 7);
  window.veloquidViewMonth = () => saved?.viewMonth || todayMonth();
  function apply() {
    if (!saved) return;
    hidden = false; // Hide balances was removed; ignore any saved value
    desktopView =
      saved.view === "auto"
        ? matchMedia("(min-width:800px)").matches
        : saved.view === "desktop";
    uiSettings.launchQuickView = saved.launchQuickView;
    uiSettings.notificationPreview = saved.notifications;
    uiSettings.billPreview = saved.billReminders;
    communicationPreview = {
      product: saved.productEmails,
      research: saved.researchEmails,
    };
    reportGrouping = saved.reportGrouping;
    dashboardCredits = saved.includeCredits;
    dashboardFilterTags = new Set(
      saved.dashboardTagIds
        .map((id) => tagItems.find((t) => t.id === id)?.name)
        .filter(Boolean),
    );
    flowCatalogue = [
      ...structuredClone(defaultCatalogue),
      ...saved.institutions.map((row) => ({
        ...row,
        key: row.id,
        logo: window.veloquidInstitutionLogo?.(row.name) || "assets/account-balance.svg",
      })),
    ];
    const url = new URL(location.href);
    url.searchParams.set("view", desktopView ? "desktop" : "phone");
    if (url.href !== location.href) history.replaceState(null, "", url);
  }
  async function refresh() {
    const response = await window.veloquidWorkspace.request("/api/preferences");
    version = response.version;
    saved = response.data;
    apply();
  }
  window.veloquidPreferencesRefresh = refresh;
  async function save(change) {
    if (!saved) return;
    const drafts = ["flow-catalogue-form", "feedback-form"]
      .map((id) => {
        const form = document.getElementById(id);
        return form
          ? {
              id,
              dataset: { ...form.dataset },
              values: [...new FormData(form)].filter(
                ([, value]) => typeof value === "string",
              ),
            }
          : null;
      })
      .filter(Boolean);
    const restore = () => {
      for (const draft of drafts) {
        const form = document.getElementById(draft.id);
        if (!form) continue;
        Object.assign(form.dataset, draft.dataset);
        for (const [name, value] of draft.values) {
          const field = form.elements.namedItem(name);
          if (field && "value" in field) field.value = value;
        }
      }
    };
    try {
      const done = await window.veloquidConnectedCommand(
        "preferences",
        "/api/preferences",
        { version, data: { ...saved, ...change } },
        refresh,
      );
      render();
      if (!done) restore();
      if (done)
        toast(
          "Preferences saved. No external notification or message was sent.",
        );
      return done;
    } catch (e) {
      render();
      restore();
      toast(e.message);
      return false;
    }
  }
  window.veloquidSetViewMonth = (value) => save({ viewMonth: value });
  const shift = (value, amount) => {
    const d = new Date(value + "-01T12:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + amount);
    return d.toISOString().slice(0, 7);
  };
  window.addEventListener(
    "click",
    (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      if (
        button.hasAttribute("data-spend-transactions") &&
        dashboardView === 1
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const categoryName = selectedSpend;
        dashboardView = 0;
        void save({ viewMonth: shift(window.veloquidViewMonth(), -1) }).then(
          (done) => {
            if (done) {
              category = categoryName;
              accountFilter = "all";
              search = "";
              location.hash = "transactions";
            }
          },
        );
        return;
      }
      let patch = null;
      if (button.id === "desktop-view" || button.id === "phone-view")
        patch = { view: button.id === "desktop-view" ? "desktop" : "phone" };
      if (button.id === "privacy") patch = { hidden: !hidden };
      if (button.hasAttribute("data-view-month"))
        patch = {
          viewMonth: shift(
            window.veloquidViewMonth(),
            Number(button.dataset.viewMonth),
          ),
        };
      if (patch) {
        event.preventDefault();
        event.stopImmediatePropagation();
        void save(patch);
      }
      if (button.hasAttribute("data-session-logout")) {
        event.preventDefault();
        event.stopImmediatePropagation();
        void window.veloquidWorkspace
          .request("/api/auth/logout", { method: "POST", body: "{}" })
          .then(() => location.replace("/login"))
          .catch((e) => toast(e.message));
      }
      if (button.hasAttribute("data-edit-institution")) {
        const row = saved.institutions.find(
            (t) => t.id === button.dataset.editInstitution,
          ),
          form = $("#flow-catalogue-form");
        if (row && form) {
          form.dataset.institutionId = row.id;
          form.querySelector("[name=name]").value = row.name;
          form.querySelector("[name=kind]").value = row.kind;
          form.querySelector("button").textContent = "Save institution";
        }
        return;
      }
      if (button.hasAttribute("data-remove-institution")) {
        const id = button.dataset.removeInstitution;
        if (
          confirm("Remove this directory entry? Saved accounts will be kept.")
        )
          void save({
            institutions: saved.institutions.filter((t) => t.id !== id),
          });
        return;
      }
      if (button.hasAttribute("data-new-subscription")) {
        event.preventDefault();
        event.stopImmediatePropagation();
        openPrediction();
        $("#feature-fields select[name=frequency]").value = "Monthly";
        $("#feature-fields input[name=count]").value = "12";
      }
    },
    true,
  );
  const switches = {
    "notification-preview": "notifications",
    "bill-preview": "billReminders",
    "launch-quickview": "launchQuickView",
    "product-emails": "productEmails",
    "research-emails": "researchEmails",
  };
  window.addEventListener(
    "change",
    (event) => {
      if (switches[event.target.id]) {
        event.stopImmediatePropagation();
        const key = switches[event.target.id],
          checked = event.target.checked;
        event.target.checked = saved[key];
        void save({ [key]: checked });
      }
      if (event.target.id === "report-grouping") {
        event.stopImmediatePropagation();
        void save({ reportGrouping: event.target.value });
      }
      if (event.target.id === "view-month") {
        event.stopImmediatePropagation();
        void save({ viewMonth: event.target.value });
      }
    },
    true,
  );
  window.addEventListener(
    "submit",
    (event) => {
      const form = event.target;
      if (
        ![
          "dashboard-options-form",
          "flow-catalogue-form",
          "feedback-form",
        ].includes(form.id)
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const data = new FormData(form);
      if (form.id === "dashboard-options-form") {
        void save({
          includeCredits: data.has("credits"),
          dashboardTagIds: data
            .getAll("tag")
            .map((name) => tagItems.find((t) => t.name === name)?.id)
            .filter(Boolean),
        });
      } else if (form.id === "feedback-form")
        void save({ feedback: String(data.get("feedback") || "") });
      else {
        const name = String(data.get("name") || "").trim();
        if (
          !name ||
          flowCatalogue.some(
            (t) =>
              t.key !== form.dataset.institutionId &&
              t.name.toLowerCase() === name.toLowerCase(),
          )
        ) {
          toast("Choose a unique institution name.");
          return;
        }
        const id =
          form.dataset.institutionId ||
          (form.dataset.institutionId = crypto.randomUUID());
        void save({
          institutions: saved.institutions.some((t) => t.id === id)
            ? saved.institutions.map((t) =>
                t.id === id ? { id, name, kind: String(data.get("kind")) } : t,
              )
            : [
                ...saved.institutions,
                { id, name, kind: String(data.get("kind")) },
              ],
        }).then((done) => {
          if (done) flowGo("addaccount");
        });
      }
    },
    true,
  );
  document.addEventListener("click", (event) => {
    if (event.target.closest("button")?.id === "reset") {
      apply();
      render();
      toast("Saved data and preferences were kept.");
    }
  });
  featurePages.support = () =>
    `<form id="feedback-form" class="detail-content"><h2>Feedback & support</h2><label for="feedback">Local feedback draft</label><textarea id="feedback" name="feedback" maxlength="2000" rows="6">${esc(saved?.feedback || "")}</textarea><p class="offline-info">Saved privately in this workspace. No support recipient or delivery service is configured.</p><button class="source-action">Save draft</button></form>`;
  featurePages.subscriptions = () => {
    const groups = new Map();
    for (const event of events.filter((row) => row.frequency !== "One-off")) {
      const id = event.seriesId || event.id;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(event);
    }
    return `<div class="detail-content"><h2>Subscriptions & recurring bills</h2><p class="offline-info">These are your saved planner series. Paid markers do not make payments. Series contain a finite set of scheduled occurrences.</p><button class="source-action" data-new-subscription>Add recurring payment</button></div>${
      [...groups.values()]
        .map((rows) => {
          rows.sort((a, b) => a.date.localeCompare(b.date));
          const next = rows.find((t) => !t.paid) || rows[rows.length - 1];
          return `<button class="source-account" data-edit-event="${next.id}"><div>${esc(next.name)}<small>${esc(next.frequency)} · ${rows.some((t) => !t.paid) ? "Next: " + fmtDate(next.date) : "All occurrences marked paid"}</small></div><strong>${money(next.amount)}</strong></button>`;
        })
        .join("") || '<p class="empty">No recurring payments saved.</p>'
    }<a class="source-action" href="#planner">Open planner</a>`;
  };
  featurePages.about = () =>
    `<div class="detail-content about-copy"><img src="assets/veloquid.svg" alt="Veloquid logo"><h2>Veloquid</h2><p>Your accounts, transactions, spending and plans in one saved workspace.</p><p>Bank feeds await provider setup. Statement processing is local. Optional Gemini suggestions are available from Money insights.</p><a class="source-action" href="#onboarding">View introduction</a></div>`;
  helpContent.budgets.text =
    "Budget spending follows saved outgoing transactions with the selected tags and saved period settings. Internal transfers and incoming refunds are excluded from gross spending.";
  helpContent.planner.text =
    "Saved predictions project recorded balances for 30 days. Overdue predictions are included on day one. Paid markers do not make payments. Series edits can apply to one, following or all occurrences.";
  const accountControls = () =>
    `<div class="detail-content"><h2>Your Veloquid account</h2><p>Your signed-in workspace uses expiring, revocable sessions. Bank credentials are not collected here.</p><button class="source-action" data-session-logout>Sign out</button><a class="quiet" href="#profile">Edit profile</a></div>`;
  featurePages.accountsettings = accountControls;
  featurePages.authpreview = accountControls;
  const beforeRender = render;
  render = function () {
    apply();
    if (location.hash === "#help" && !helpContent[helpTopic])
      helpTopic = "dashboard";
    beforeRender();
    if (
      page === "notifications" &&
      saved?.notifications &&
      saved?.billReminders
    ) {
      const end = new Date(Date.now() + 7 * 86400000)
          .toISOString()
          .slice(0, 10),
        rows = events
          .filter((e) => !e.paid && e.date <= end)
          .sort((a, b) => a.date.localeCompare(b.date));
      const block = document.createElement("section");
      block.className = "detail-content";
      block.innerHTML =
        "<h2>In-app reminders</h2>" +
        (rows
          .map(
            (row) =>
              `<button class="source-account" data-edit-event="${row.id}"><div>${esc(row.name)}<small>${fmtDate(row.date)}</small></div><strong>${money(row.amount)}</strong></button>`,
          )
          .join("") ||
          "<p>No unpaid predictions due within the next seven days.</p>");
      $("#main").appendChild(block);
    }
    if (["notifications", "communications"].includes(page)) {
      for (const small of $("#main").querySelectorAll("small"))
        small.textContent = "Saved preference; delivery is not configured";
      for (const note of $("#main").querySelectorAll(".offline-info"))
        note.textContent =
          "Preferences are saved in this workspace. No external notifications, invitations or emails are sent.";
    }
    if (page === "settings")
      for (const note of $("#main").querySelectorAll(".offline-info"))
        note.textContent =
          "Profile and preferences are saved. Bank feeds and external notification delivery are not configured.";
    if (page === "more")
      for (const note of $("#main").querySelectorAll(".offline-info"))
        note.textContent =
          "Your workspace data is saved. Reset only resets transient demo controls.";
    if (page === "catalogentry" && saved?.institutions.length) {
      const directory = document.createElement("section");
      directory.className = "detail-content";
      directory.innerHTML =
        "<h3>Your institutions</h3>" +
        saved.institutions
          .map(
            (row) =>
              `<div class="detail-line"><span>${esc(row.name)} · ${esc(row.kind)}</span><span><button class="quiet" data-edit-institution="${row.id}">Edit</button><button class="quiet" data-remove-institution="${row.id}">Remove</button></span></div>`,
          )
          .join("");
      $("#main").appendChild(directory);
    }
    if (page === "more") {
      const label = $("#reset span");
      if (label) label.textContent = "Reset view controls";
    }
    if (page === "catalogentry")
      for (const note of $("#main").querySelectorAll(".offline-info"))
        note.textContent =
          "Custom institutions are saved labels for manual accounts; they do not enable provider connections.";
  };
  window.veloquidPreferencesMount = async () => {
    await refresh();
    await window.veloquidRecover("preferences", refresh);
    // Redesign: the app always opens on Home; Quick View is in ☰
    if (false && window.veloquidInitialRouteMissing && saved.launchQuickView)
      history.replaceState(
        null,
        "",
        location.pathname + location.search + "#quickview",
      );
    window.veloquidInitialRouteMissing = false;
  };
})();
