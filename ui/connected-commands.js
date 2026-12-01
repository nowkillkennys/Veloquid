"use strict";
(() => {
  const scopes = new Map();
  function state(scope) {
    if (!scopes.has(scope)) {
      const key =
        sessionStorage.getItem(
          `veloquid-pending-${scope}:${window.veloquidWorkspace.owner}`,
        ) || "";
      scopes.set(scope, {
        key: /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key)
          ? key
          : "",
        body: "",
        busy: false,
      });
    }
    return scopes.get(scope);
  }
  function clear(scope, s) {
    s.key = "";
    s.body = "";
    sessionStorage.removeItem(
      `veloquid-pending-${scope}:${window.veloquidWorkspace.owner}`,
    );
  }
  async function resolve(scope, refresh) {
    const s = state(scope);
    if (!s.key) return false;
    const data = await window.veloquidWorkspace.request(
      "/api/accounts?command=" + s.key,
    );
    if (!data.receipt) return false;
    await refresh();
    clear(scope, s);
    return true;
  }
  window.veloquidRecover = resolve;
  window.veloquidCommandBusy = (scope) => state(scope).busy;
  window.veloquidConnectedCommand = async (scope, path, input, refresh) => {
    const s = state(scope);
    if (s.busy) return false;
    s.busy = true;
    document.body.classList.add(scope + "-saving");
    try {
      await window.veloquidWorkspace.checkSession();
      if (await resolve(scope, refresh)) {
        toast(
          "The earlier change was saved. Review it before saving another change.",
        );
        return false;
      }
      const body = JSON.stringify(input);
      if (s.body && s.body !== body)
        throw new Error(
          "Retry the original change or reload before changing its details.",
        );
      if (!s.key) {
        s.key = crypto.randomUUID();
        sessionStorage.setItem(
          `veloquid-pending-${scope}:${window.veloquidWorkspace.owner}`,
          s.key,
        );
      }
      s.body = body;
      try {
        await window.veloquidWorkspace.request(path, {
          method: "POST",
          headers: { "Idempotency-Key": s.key },
          body,
        });
      } catch (e) {
        if ([400, 404, 413].includes(e.status)) s.body = "";
        else if (e.status === 409) {
          if (await resolve(scope, refresh)) {
            toast("The earlier change was saved. Review your workspace.");
            return false;
          }
          await refresh();
          clear(scope, s);
        }
        throw e;
      }
      try {
        await refresh();
      } catch {
        throw new Error(
          "Change saved. Reload to refresh before making another change.",
        );
      }
      clear(scope, s);
      return true;
    } finally {
      s.busy = false;
      document.body.classList.remove(scope + "-saving");
    }
  };
})();
