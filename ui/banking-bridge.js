"use strict";
// Prepared provider UI only: no consent, credentials or provider requests.
(() => {
  let status = null, unavailable = false;
  const gated = new Set(["bankpermissions", "bankhandoff", "bankreturn", "bankdiscovery", "bankmatching"]);
  function setup() {
    if (status?.providers.some(p => p.enabled)) return window.veloquidBankProviderChoices?.() || "<p>Loading bank setup…</p>";
    const providers = status?.providers || [
      { id: "plaid", name: "Plaid" }, { id: "enable-banking", name: "Enable Banking" },
    ];
    return `<div class="flow-progress"><span>Add accounts</span><span>Bank connection setup</span></div><div class="detail-content"><h2>${esc(selectedBank.name || "Bank connection")}</h2><p>A supported read-only connection can retrieve selected account balances and transactions. No bank credentials are collected here.</p>${unavailable ? '<p role="alert">Bank connection setup is unavailable. You can still add a manual account or import a statement.</p>' : ''}${providers.map(p => `<div class="review-account"><strong>${esc(p.name)}</strong><span>${p.id === "plaid" ? "Personal production access declined — Sandbox test data only" : "Awaiting personal-use and UK access confirmation — not connected"}</span></div>`).join("")}<p>Plaid declined production access for personal use. Its Sandbox contains test data only. Enable Banking access and UK coverage remain unconfirmed. No authorisation has started and no account has been connected.</p><h3>Initial institutions</h3><p>${(status?.institutions || [{name:"Monzo UK"},{name:"Barclays UK"},{name:"Revolut UK"},{name:"Capital One UK"},{name:"Aqua / NewDay"}]).map(i => esc(i.name) + " — coverage unconfirmed").join("<br>")}</p><button class="source-action" data-flow-method="manual">Add manually</button><button class="quiet" data-flow-method="statement">Import a statement</button><a class="quiet" href="#connectionmethod">Back to account methods</a></div>`;
  }
  for (const route of gated) {
    featurePages[route] = setup;
    names[route] = featureTitles[route] = extraTitles[route] = "Bank connection setup";
  }
  const originalReview = featurePages.bankreview;
  featurePages.bankreview = () => flowMethod === "manual" ? originalReview() : setup();
  // Guard the callable save hook as well as DOM events; simulation cannot persist.
  const saveFlow = window.veloquidSaveFlow;
  window.veloquidSaveFlow = () => {
    if (flowMethod !== "manual") {
      flowGo("bankhandoff");
      return Promise.resolve();
    }
    return saveFlow();
  };
  window.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target.closest("button,a") : null;
    if (!target) return;
    if (target.hasAttribute("data-flow-outcome") ||
        target.hasAttribute("data-statement-preview") ||
        (target.hasAttribute("data-flow-confirm") && flowMethod !== "manual")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      flowGo("bankhandoff");
    }
  }, true);
  window.addEventListener("submit", event => {
    if (["flow-discovery-form", "flow-matching-form"].includes(event.target.id)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      flowGo("bankhandoff");
    }
  }, true);
  const beforeRender = render;
  render = function () {
    beforeRender();
    if (page === "connectionmethod") {
      const open = document.querySelector('[data-flow-method="openbanking"] small');
      if (open) open.textContent = "Enable Banking — awaiting access; Plaid is Sandbox-only";
    }
  };
  const mount = window.veloquidUiMount;
  window.veloquidUiMount = async bootstrap => {
    status = null;
    unavailable = false;
    await mount(bootstrap);
    const workspace = window.veloquidWorkspace;
    const owner = workspace.owner;
    try {
      const data = await workspace.request("/api/banking/status", {
        signal: AbortSignal.timeout(8000),
      });
      if (workspace.owner !== owner || owner !== bootstrap.user.id) return;
      // Fail closed even if a future/invalid response claims activation.
      if (!Array.isArray(data.providers) || data.providers.length !== 2 ||
          data.providers.some(p => typeof p.enabled !== "boolean") || !Array.isArray(data.institutions))
        throw new Error("Unexpected provider status");
      status = data;
      window.veloquidBankingStatus = data;
      if (window.veloquidBankConnectionsMount) await window.veloquidBankConnectionsMount();
    } catch {
      if (workspace.owner !== owner) return;
      unavailable = true;
    }
    if (workspace.owner === owner && document.querySelector(".complete-ui")) render();
  };
})();
