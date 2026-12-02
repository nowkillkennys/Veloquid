import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const files = [
  "app.js",
  "features.js",
  "extras.js",
  "bank-flow.js",
  "finishing.js",
  "desktop.js",
];
mkdirSync("public/ui", { recursive: true });
for (const file of files) {
  let source = readFileSync("reference-ui/" + file, "utf8");
  if (file === "bank-flow.js") {
    const needle = "if(t.hasAttribute('data-flow-confirm')){";
    if (!source.includes(needle)) throw new Error("Missing account flow hook");
    source = source.replace(
      needle,
      needle +
        "if(window.veloquidSaveFlow){e.preventDefault();e.stopImmediatePropagation();void window.veloquidSaveFlow();return;}",
    );
  }
  if (file === "app.js") {
    const needle = "if(t.hasAttribute('data-remove-account')){";
    if (!source.includes(needle))
      throw new Error("Missing account removal hook");
    source = source.replace(
      needle,
      needle +
        "if(window.veloquidRemoveAccount){e.preventDefault();e.stopImmediatePropagation();void window.veloquidRemoveAccount();return;}",
    );
  }
  if (file === "app.js")
    source = source
      .replace("const monthTx=", "let monthTx=")
      .replace("const previousSpend=", "let previousSpend=")
      .replace("const period=", "let period=")
      .replace("const spend=", "let spend=");
  if (file === "features.js")
    source = source
      .replace("const budgetTx=", "let budgetTx=")
      .replace("const budgetUsed=", "let budgetUsed=");
  writeFileSync("public/ui/" + file, source);
}
writeFileSync(
  "public/ui/session-bridge.js",
  readFileSync("ui/session-bridge.js", "utf8"),
);
const html = readFileSync("reference-ui/index.html", "utf8"),
  body = html.split("<body>")[1]?.split("</body>")[0];
if (!body || body.includes("<script")) throw new Error("Unexpected UI markup");
writeFileSync(
  "lib/ui-markup.ts",
  "// Generated from the selected, preserved UI.\nexport const uiMarkup=" +
    JSON.stringify(body) +
    ";\n",
);

writeFileSync(
  "public/ui/profile-bridge.js",
  readFileSync("ui/profile-bridge.js", "utf8"),
);

writeFileSync(
  "public/ui/tags-bridge.js",
  readFileSync("ui/tags-bridge.js", "utf8"),
);

writeFileSync(
  "public/ui/budgets-bridge.js",
  readFileSync("ui/budgets-bridge.js", "utf8"),
);

writeFileSync(
  "public/ui/planner-bridge.js",
  readFileSync("ui/planner-bridge.js", "utf8"),
);

for (const file of ["connected-commands.js", "ledger-bridge.js"])
  writeFileSync("public/ui/" + file, readFileSync("ui/" + file, "utf8"));

for (const file of ["institution-logos.js", "preferences-bridge.js", "analytics-bridge.js"])
  writeFileSync("public/ui/" + file, readFileSync("ui/" + file, "utf8"));

for (const file of ["account-controls.js", "statements-bridge.js", "banking-bridge.js", "bank-connections.js", "monzo-direct.js", "monzo-connection.js", "auto-tags.js", "quick-tag.js", "recurring.js", "add-account.js", "insights-bridge.js", "detail-navigation.js"])
  writeFileSync("public/ui/" + file, readFileSync("ui/" + file, "utf8"));
