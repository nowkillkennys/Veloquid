"use client";
import { useEffect, useState } from "react";
import type { AccountView } from "@/lib/domain/accounts";
import { uiMarkup } from "@/lib/ui-markup";
interface Bootstrap {
  user: { id: string; username: string };
  accounts: AccountView[];
}
declare global {
  interface Window {
    veloquidUiMount?: (input: Bootstrap) => Promise<void>;
    veloquidInitialRouteMissing?: boolean;
  }
}
const files = [
  "app.js",
  "features.js",
  "extras.js",
  "bank-flow.js",
  "finishing.js",
  "desktop.js",
  "institution-logos.js",
  "session-bridge.js",
  "profile-bridge.js",
  "tags-bridge.js",
  "budgets-bridge.js",
  "planner-bridge.js",
  "connected-commands.js",
  "ledger-bridge.js",
  "preferences-bridge.js",
  "analytics-bridge.js",
  "account-controls.js",
  "statements-bridge.js",
  "banking-bridge.js",
  "bank-connections.js",
  "monzo-direct.js",
  "monzo-connection.js",
  "auto-tags.js",
  "quick-tag.js",
  "recurring.js",
  "add-account.js",
  "insights-bridge.js",
  "detail-navigation.js",
];
let loading: Promise<void> | undefined;
function loadSelectedUi() {
  return (loading ??= (async () => {
    for (const file of files)
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "/ui/" + file;
        script.async = false;
        script.onload = () => resolve();
        script.onerror = () =>
          reject(new Error("Unable to load the selected UI. Reload to retry."));
        document.body.appendChild(script);
      });
  })());
}
export function CompleteUi({ user, accounts }: Bootstrap) {
  const [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        if (window.veloquidInitialRouteMissing === undefined)
          window.veloquidInitialRouteMissing = !location.hash;
        if (!location.hash)
          history.replaceState(
            null,
            "",
            location.pathname + location.search + "#dashboard",
          );
        if (!new URL(location.href).searchParams.has("view")) {
          const url = new URL(location.href);
          url.searchParams.set(
            "view",
            matchMedia("(min-width:800px)").matches ? "desktop" : "phone",
          );
          history.replaceState(null, "", url);
        }
        await loadSelectedUi();
        if (!alive) return;
        if (!window.veloquidUiMount)
          throw new Error("Unable to initialise Veloquid. Reload to retry.");
        await window.veloquidUiMount({ user, accounts });
        if (alive) setReady(true);
      } catch (e) {
        if (alive)
          setError(e instanceof Error ? e.message : "Unable to load Veloquid");
      }
    })();
    return () => {
      alive = false;
    };
  }, [user, accounts]);
  return (
    <>
      <div
        className={ready ? "complete-ui" : "complete-ui ui-loading"}
        dangerouslySetInnerHTML={{ __html: uiMarkup }}
      />
      {!ready && (
        <div className="ui-starting" role={error ? "alert" : "status"}>
          {error || "Loading Veloquid…"}
        </div>
      )}
    </>
  );
}
