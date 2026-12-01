"use strict";
(() => {
  let version = 0,
    saved = [],
    savedDetailed = false,
    pendingKey = "",
    pendingBody = "",
    busy = false;
  const workspace = () => window.veloquidWorkspace;
  const storageKey = () => `veloquid-pending-tags:${workspace().owner}`;
  const uuid =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  function apply(remap = false) {
    if (remap) {
      const mapping = new Map(
        tagItems
          .filter((t) => t.custom)
          .map((old) => [
            old.name,
            saved.find((t) => t.id === old.id)?.name || null,
          ]),
      );
      for (const tx of transactions)
        if (mapping.has(tx.category))
          tx.category = mapping.get(tx.category) || "Uncategorised";
      for (const budget of budgets)
        budget.tags = (budget.tags || [budget.name]).flatMap((name) =>
          mapping.has(name)
            ? mapping.get(name)
              ? [mapping.get(name)]
              : []
            : [name],
        );
      if (mapping.has(category))
        category = mapping.get(category) || "All categories";
    }
    tagItems = [
      ...structuredClone(originalTags),
      {
        id: "uncategorised",
        name: "Uncategorised",
        color: "#999999",
        custom: false,
        parent: "",
      },
      ...saved.map((t) => ({ ...t, custom: true })),
    ];
    detailedTags = savedDetailed;
    customTagIcons = Object.create(null);
    for (const tag of saved) customTagIcons[tag.name] = tag.icon;
  }
  window.veloquidTagsHydrate = function (data) {
    version = data.version;
    saved = data.tags;
    savedDetailed = data.detailed;
    apply(true);
  };
  async function refresh() {
    window.veloquidTagsHydrate(await workspace().request("/api/tags"));
    if (window.veloquidBudgetsRefresh) await window.veloquidBudgetsRefresh();
    if (window.veloquidLedgerRefresh) await window.veloquidLedgerRefresh();
    if (window.veloquidPreferencesRefresh)
      await window.veloquidPreferencesRefresh();
  }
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
    if ($("#feature-dialog")?.open) $("#feature-error").textContent = message;
    toast(message);
  }
  async function save(tags, detailed = savedDetailed) {
    if (busy) return;
    busy = true;
    document.body.classList.add("tags-saving");
    try {
      await workspace().checkSession();
      if (pendingKey && (await resolve())) {
        error(
          "The earlier tag change was saved. Review your tags before changing them again.",
        );
        return;
      }
      const body = JSON.stringify({ version, tags, detailed });
      if (pendingBody && pendingBody !== body)
        throw new Error(
          "Retry the original tag change or reload before changing its details.",
        );
      if (!pendingKey) {
        pendingKey = crypto.randomUUID();
        sessionStorage.setItem(storageKey(), pendingKey);
      }
      pendingBody = body;
      try {
        await workspace().request("/api/tags", {
          method: "POST",
          headers: { "Idempotency-Key": pendingKey },
          body,
        });
      } catch (e) {
        if (e.status === 400) pendingBody = "";
        else if (e.status === 409) {
          if (await resolve()) {
            error("The earlier change was saved. Review your saved tags.");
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
          "Tag changes saved. Reload to refresh them before making another change.",
        );
      }
      clearPending();
      if ($("#feature-dialog").open) $("#feature-dialog").close();
      render();
      toast(
        "Custom tags saved. Transaction assignments and budget links are saved.",
      );
    } catch (e) {
      error(e.message || "Unable to save. Retry the same tag change.");
    } finally {
      busy = false;
      document.body.classList.remove("tags-saving");
    }
  }
  const dialogBeforeTags = featureDialog;
  featureDialog = function (...args) {
    dialogBeforeTags(...args);
    const form = $("#feature-form");
    form.querySelector("button[type=submit]").hidden = false;
    form.dataset.tagDraftId =
      args[0] === "tag" && !args[1] ? crypto.randomUUID() : "";
    form.querySelector("button[type=submit]").textContent =
      args[0] === "tag" ? "Save tag" : "Save changes";
  };
  window.addEventListener(
    "submit",
    (event) => {
      if (event.target.id !== "feature-form" || featureFormType !== "tag")
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (busy) return;
      const data = new FormData(event.target),
        name = String(data.get("name") || "").trim(),
        existing = saved.find((t) => t.id === featureFormId);
      if (featureFormId && !existing) {
        error("Reload this tag before editing.");
        return;
      }
      const row = {
        id: existing?.id || event.target.dataset.tagDraftId,
        name,
        color: String(data.get("color") || ""),
        icon: String(data.get("tag-icon") || ""),
        parent: detailedTags
          ? String(data.get("parent") || "")
          : existing?.parent || "",
      };
      // Rename child references atomically with their parent; never leave orphaned parents.
      const tags = saved.map((t) => ({
        ...t,
        parent: existing && t.parent === existing.name ? name : t.parent,
      }));
      const index = tags.findIndex((t) => t.id === row.id);
      if (index < 0) tags.push(row);
      else tags[index] = row;
      void save(tags);
    },
    true,
  );
  window.addEventListener(
    "click",
    (event) => {
      const button = event.target.closest("button");
      if (!button?.hasAttribute("data-delete-tag")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (busy) return;
      const row = saved.find((t) => t.id === button.dataset.deleteTag);
      if (!row) return;
      if (
        !confirm(
          "Permanently delete this custom tag? It will be removed from saved budget selections. Saved transactions using it move to Uncategorised, and child tags lose this parent.",
        )
      )
        return;
      void save(
        saved
          .filter((t) => t.id !== row.id)
          .map((t) => ({
            ...t,
            parent: t.parent === row.name ? "" : t.parent,
          })),
      );
    },
    true,
  );
  window.addEventListener(
    "change",
    (event) => {
      if (event.target.id !== "detailed-tags") return;
      event.stopImmediatePropagation();
      const checked = event.target.checked;
      event.target.checked = savedDetailed;
      void save(
        saved.map((t) => ({ ...t })),
        checked,
      );
    },
    true,
  );
  document.addEventListener("click", (event) => {
    if (event.target.closest("button")?.id === "reset") {
      apply();
      render();
      toast(
        "Demo examples reset. Saved accounts, profile and custom tags were kept.",
      );
    }
  });
  const renderBeforeTags = render;
  render = function () {
    renderBeforeTags();
    if (page === "tags") {
      const note = document.createElement("p");
      note.className = "offline-info";
      note.textContent =
        "Up to 25 custom tags, with colours, icons and optional parents, are saved to your workspace. Transaction assignments are saved and budget spending uses saved outgoing transactions.";
      $("#main").prepend(note);
    }
    if ($("#feature-dialog")?.open && featureFormType === "tag") {
      const button = $("#feature-form button[type=submit]");
      if (button) button.textContent = "Save tag";
    }
  };
  window.veloquidTagsMount = async () => {
    pendingKey = sessionStorage.getItem(storageKey()) || "";
    if (pendingKey && !uuid.test(pendingKey)) clearPending();
    await refresh();
    if (pendingKey) await resolve();
  };
})();
