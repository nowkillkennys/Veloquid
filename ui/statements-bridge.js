"use strict";
// The Statements screen (upload, review gates, balance save, history import, AI suggestions) is now a React screen:
// components/statements/statements-screen.tsx. This bridge only keeps the legacy route name resolving, so the hidden
// legacy renderer never handles uploads or saves a second time.
(() => {
  featurePages.statementplaceholder = function () {
    return '<div class="detail-content"><p>Statements open in the new Statements screen.</p></div>';
  };
  window.veloquidStatementsMount = async () => {};
})();
