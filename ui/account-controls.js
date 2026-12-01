"use strict";
(() => {
  featurePages.loginsettings = () =>
    `<form id="password-change-form" class="detail-content"><h2>Change password</h2><label>Current password</label><input name="current" type="password" autocomplete="current-password" maxlength="1024" required><label>New password</label><input name="next" type="password" autocomplete="new-password" minlength="12" maxlength="128" required><label>Confirm new password</label><input name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="128" required><p class="offline-info">Use 12–128 characters. Changing the password signs out every session, including this one. Recovery by email is not configured.</p><p id="password-change-error" role="alert" class="error-text"></p><button class="source-action">Change password and sign out</button></form>`;
  let busy = false;
  window.addEventListener(
    "submit",
    (event) => {
      if (event.target.id !== "password-change-form") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (busy) return;
      const form = event.target,
        data = new FormData(form);
      if (data.get("next") !== data.get("confirm")) {
        $("#password-change-error").textContent = "New passwords do not match.";
        return;
      }
      busy = true;
      form.querySelector("button").disabled = true;
      void window.veloquidWorkspace
        .request("/api/auth/password", {
          method: "POST",
          body: JSON.stringify({
            current: String(data.get("current")),
            next: String(data.get("next")),
          }),
        })
        .then(() => location.replace("/login"))
        .catch((e) => {
          $("#password-change-error").textContent =
            e.message +
            " If the connection failed after saving, try signing in with the new password.";
        })
        .finally(() => {
          busy = false;
          form.querySelector("button").disabled = false;
          form.reset();
        });
    },
    true,
  );
  featurePages.securitypreview = () =>
    `<div class="detail-content"><h2>Connection and security status</h2><p>Your workspace uses local sign-in, encrypted stored records and owner checks.</p><div class="detail-line"><span>Bank feeds</span><span>Not configured</span></div><div class="detail-line"><span>AI document processing</span><span>Not configured; no documents sent</span></div><div class="detail-line"><span>PDF processing</span><span>Local extraction and manual review</span></div><a class="source-action" href="#loginsettings">Change password</a><a class="quiet" href="#statementplaceholder">Import a statement</a></div>`;
})();
