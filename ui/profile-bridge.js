"use strict";
(() => {
  let version = 0,
    saved = { firstName: "", pronoun: "", salary: "", goal: "" },
    pendingKey = "",
    pendingBody = "",
    busy = false;
  const workspace = () => window.veloquidWorkspace;
  const storageKey = () => `veloquid-pending-profile:${workspace().owner}`;
  const uuid =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  function decimal(minor) {
    if (minor === null) return "";
    const value = BigInt(minor);
    return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
  }
  function apply() {
    sampleProfile = { ...saved };
    uiSettings.name = saved.firstName || "You";
  }
  async function refresh() {
    const data = await workspace().request("/api/profile");
    version = data.version;
    saved = data.profile
      ? {
          firstName: data.profile.firstName,
          pronoun: data.profile.pronoun,
          salary: decimal(data.profile.salaryMinor),
          goal: data.profile.goal,
        }
      : { firstName: "", pronoun: "", salary: "", goal: "" };
    apply();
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
  function showError(message) {
    let error = $("#profile-save-error");
    if (!error) {
      error = document.createElement("p");
      error.id = "profile-save-error";
      error.className = "error-text";
      error.setAttribute("role", "alert");
      ($("#profile-wizard-form") || $("#profile-form"))?.appendChild(error);
    }
    error.textContent = message;
    toast(message);
  }
  async function save(profile) {
    if (busy) return;
    busy = true;
    document.body.classList.add("profile-saving");
    try {
      await workspace().checkSession();
      if (pendingKey && (await resolve())) {
        showError(
          "The earlier profile save completed. Review the saved answers before making another change.",
        );
        return;
      }
      const body = JSON.stringify({ version, profile });
      if (pendingBody && pendingBody !== body)
        throw new Error(
          "Retry the original profile save or reload before changing its details.",
        );
      if (!pendingKey) {
        pendingKey = crypto.randomUUID();
        sessionStorage.setItem(storageKey(), pendingKey);
      }
      pendingBody = body;
      try {
        await workspace().request("/api/profile", {
          method: "POST",
          headers: { "Idempotency-Key": pendingKey },
          body,
        });
      } catch (error) {
        if (error.status === 400) pendingBody = "";
        else if (error.status === 409) {
          if (await resolve()) {
            showError("The earlier save completed. Review your saved profile.");
            return;
          }
          await refresh();
          clearPending();
          render();
        }
        throw error;
      }
      try {
        await refresh();
      } catch {
        throw new Error(
          "Profile saved. Reload to refresh your answers before saving again.",
        );
      }
      clearPending();
      wizardStep = 0;
      location.hash = "profile";
      render();
      toast("Profile saved to your workspace.");
    } catch (error) {
      showError(
        error.message || "Unable to save. Retry the same profile details.",
      );
    } finally {
      busy = false;
      document.body.classList.remove("profile-saving");
    }
  }
  function advance(skip, form) {
    if (busy) return;
    const fields = ["firstName", "pronoun", "salary", "goal"],
      key = fields[wizardStep];
    const value = skip ? "" : String(new FormData(form).get(key) || "").trim();
    if (
      key === "salary" &&
      value !== "" &&
      (!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(value) ||
        Number(value) > 10000000)
    ) {
      showError(
        "Enter a yearly salary from £0 to £10,000,000 with at most two decimal places, or skip.",
      );
      return;
    }
    sampleProfile = { ...sampleProfile, [key]: value };
    if (wizardStep < 3) {
      wizardStep++;
      render();
    } else void save({ ...sampleProfile });
  }
  // Window capture precedes the preserved document handlers, avoiding unsaved success messages.
  window.addEventListener(
    "submit",
    (event) => {
      const form = event.target;
      if (!["profile-wizard-form", "profile-form"].includes(form.id)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (form.id === "profile-wizard-form") advance(false, form);
      else {
        const firstName = String(new FormData(form).get("name") || "").trim();
        if (!firstName) {
          showError("Enter a name.");
          return;
        }
        void save({ ...saved, firstName });
      }
    },
    true,
  );
  window.addEventListener(
    "click",
    (event) => {
      const target = event.target.closest("button");
      if (!target?.hasAttribute("data-wizard-skip")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      advance(true, $("#profile-wizard-form"));
    },
    true,
  );
  document.addEventListener("click", (event) => {
    if (event.target.closest("button")?.id === "reset") {
      apply();
      wizardStep = 0;
      render();
      toast("Demo examples reset. Saved accounts and profile were kept.");
    }
  });
  const renderBeforeProfile = render;
  render = function () {
    renderBeforeProfile();
    if (page === "profilewizard") {
      const notice = $("#profile-wizard-form .offline-info");
      if (notice)
        notice.textContent =
          "Every question is optional. Finish saves these optional answers to your encrypted Veloquid workspace. Nothing is sent to an external service.";
      const salary = $("#wizard-salary");
      if (salary) {
        const label = $("label[for=wizard-salary]");
        if (label) label.textContent = "Approximate yearly salary (£)";
      }
    }
    if (page === "profile") {
      const button =
        $("#profile-form button[type=submit]") || $("#profile-form button");
      if (button) button.textContent = "Save profile";
      document
        .querySelectorAll("#main .detail-line > span:first-child")
        .forEach((label) => {
          label.textContent = label.textContent.replace(/^Sample /, "");
        });
    }
  };
  window.veloquidProfileMount = async () => {
    pendingKey = sessionStorage.getItem(storageKey()) || "";
    if (pendingKey && !uuid.test(pendingKey)) clearPending();
    await refresh();
    if (pendingKey) await resolve();
  };
})();
