"use client";
import { useEffect, useRef, useState } from "react";
import {
  accountKinds,
  kindLabels,
  isDebt,
  formatPence,
  type AccountKind,
  type AccountView,
} from "@/lib/domain/accounts";
const navigation = [
  ["Dashboard", "dashboard.svg", "overview"],
  ["Accounts", "accounts.svg", "accounts"],
  ["Transactions", "activity.svg", "transactions"],
  ["Budgets", "budgets.svg", "budgets"],
  ["More", "more.svg", "more"],
];
export function AccountsScreen({
  user,
  initialAccounts,
}: {
  user: { id: string; username: string };
  initialAccounts: AccountView[];
}) {
  const [accounts, setAccounts] = useState(initialAccounts),
    [desktop, setDesktop] = useState(true),
    [hidden, setHidden] = useState(false),
    [adding, setAdding] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [kind, setKind] = useState<AccountKind>("current"),
    [checking, setChecking] = useState(true),
    [recovering, setRecovering] = useState(false);
  const pending = useRef<string | null>(null);
  const storageKey = "veloquid-pending-account:" + user.id;
  const money = (n: string | bigint) => (hidden ? "••••" : formatPence(n));
  useEffect(() => {
    setDesktop(window.matchMedia("(min-width:800px)").matches);
    const key = sessionStorage.getItem(storageKey);
    if (!key) {
      setChecking(false);
      return;
    }
    pending.current = key;
    setRecovering(true);
    void (async () => {
      try {
        const response = await fetch(
          "/api/accounts?command=" + encodeURIComponent(key),
          { cache: "no-store", headers: { "X-Veloquid-Owner": user.id } },
        );
        if (response.status === 401) {
          window.location.assign("/login");
          return;
        }
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (data.receipt) {
          sessionStorage.removeItem(storageKey);
          pending.current = null;
          setRecovering(false);
          setNotice("Your previous account save was confirmed.");
          const r = await fetch("/api/accounts", {
            cache: "no-store",
            headers: { "X-Veloquid-Owner": user.id },
          });
          if (r.ok) setAccounts((await r.json()).accounts);
        } else
          setNotice(
            "A previous save is unconfirmed. Re-enter the same account details to retry it with the original save key.",
          );
      } catch {
        setNotice(
          "Unable to confirm your previous save. Re-enter its same details to retry safely.",
        );
      } finally {
        setChecking(false);
      }
    })();
  }, [storageKey]);
  useEffect(() => {
    let alive = true;
    async function checkSession() {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/auth/session", {
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (alive && data.user?.id !== user.id) {
          setAccounts([]);
          setAdding(false);
          window.location.assign("/login");
        }
      } catch {
        if (alive) {
          setAccounts([]);
          setError(
            "Unable to confirm your session. Reload before making changes.",
          );
          setChecking(true);
        }
      }
    }
    window.addEventListener("focus", checkSession);
    document.addEventListener("visibilitychange", checkSession);
    return () => {
      alive = false;
      window.removeEventListener("focus", checkSession);
      document.removeEventListener("visibilitychange", checkSession);
    };
  }, [user.id]);
  let positive = 0n,
    negative = 0n;
  for (const account of accounts) {
    const n = BigInt(account.signedMinor);
    if (n >= 0n) positive += n;
    else negative += n;
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || checking) return;
    setBusy(true);
    setError("");
    const data = new FormData(e.currentTarget),
      key = pending.current ?? crypto.randomUUID();
    pending.current = key;
    sessionStorage.setItem(storageKey, key);
    try {
      const response = await fetch("/api/accounts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": key,
          "X-Veloquid-Owner": user.id,
        },
        body: JSON.stringify({
          name: data.get("name"),
          provider: data.get("provider"),
          kind: data.get("kind"),
          balance: data.get("balance"),
        }),
      });
      if (response.status === 401) {
        window.location.assign("/login");
        return;
      }
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error ||
            "The save result is unknown. Retry the same account details.",
        );
      pending.current = null;
      sessionStorage.removeItem(storageKey);
      setRecovering(false);
      setAdding(false);
      setNotice("Account saved.");
      try {
        const read = await fetch("/api/accounts", {
          cache: "no-store",
          headers: { "X-Veloquid-Owner": user.id },
        });
        if (!read.ok) throw new Error();
        setAccounts((await read.json()).accounts);
      } catch {
        setNotice(
          "Account saved. Reload the page to refresh the account list.",
        );
      }
    } catch (err) {
      setRecovering(true);
      setError(
        err instanceof Error
          ? err.message
          : "The result is unknown. Retry the same account details with the retained save key.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={desktop ? "desktop" : ""}>
      <div className="reference-note">
        <span>Veloquid · Local demo workspace</span>
        <div className="view-switch">
          <button onClick={() => setDesktop(true)} aria-pressed={desktop}>
            Desktop
          </button>
          <button onClick={() => setDesktop(false)} aria-pressed={!desktop}>
            Phone
          </button>
        </div>
      </div>
      <div className="app-frame">
        <header className="app-bar">
          <img className="app-brand-mark" src="/assets/veloquid.svg" alt="" />
          <h1>Accounts</h1>
          <button
            aria-label="Add account"
            onClick={() => {
              setAdding(true);
              setError("");
            }}
            disabled={busy || checking}
          >
            +
          </button>
          <button
            aria-label={hidden ? "Show balances" : "Hide balances"}
            aria-pressed={hidden}
            onClick={() => setHidden((v) => !v)}
          >
            £
          </button>
        </header>
        <main className="screen-accounts">
          <div className="foundation-notice">
            Signed in as {user.username} · Accounts are persistent demo data.
            <button
              onClick={async () => {
                setBusy(true);
                try {
                  const r = await fetch("/api/auth/logout", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: "{}",
                  });
                  if (!r.ok) throw new Error();
                  window.location.assign("/login");
                } catch {
                  setError("Could not sign out. Please retry.");
                  setBusy(false);
                }
              }}
              disabled={busy}
            >
              Sign out
            </button>
          </div>
          {notice && (
            <p className="offline-info" role="status">
              {notice}
            </p>
          )}
          {error && !adding && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          <div className="account-totals">
            <div>
              <small>POSITIVE TOTAL</small>
              <strong>{money(positive)}</strong>
            </div>
            <div>
              <small>NEGATIVE TOTAL</small>
              <strong>{money(negative)}</strong>
            </div>
          </div>
          {accounts.length ? (
            <div className="source-account-list">
              {accounts.map((account) => (
                <div className="source-account" key={account.id}>
                  <img src="/assets/account-balance.svg" alt="" />
                  <div>
                    {account.name}
                    <small>
                      {account.provider} · {kindLabels[account.kind]}
                    </small>
                  </div>
                  <strong>{money(account.signedMinor)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty">
              <h2>No accounts yet</h2>
              <p>Add a bank, card or catalogue account to start.</p>
            </div>
          )}
          <button
            className="add-account-row"
            onClick={() => {
              setAdding(true);
              setError("");
            }}
            disabled={busy || checking}
          >
            + {recovering ? "Retry the original account save" : "Add account"}
          </button>
          <div className="offline-info">
            This first port includes sign-in and accounts. The remaining chosen
            screens are preserved in the{" "}
            <a
              href="http://127.0.0.1:13031/?view=desktop#dashboard"
              target="_blank"
              rel="noreferrer"
            >
              UI reference
            </a>
            . They will be connected in subsequent slices.
          </div>
        </main>
        <nav aria-label="Main navigation">
          {navigation.map(([label, asset, slug]) => (
            <a
              key={slug}
              href={slug === "accounts" ? "/accounts" : "/next/" + slug}
              className={slug === "accounts" ? "active" : ""}
              aria-current={slug === "accounts" ? "page" : undefined}
            >
              <img src={"/assets/" + asset} alt="" />
              <span>{label}</span>
            </a>
          ))}
        </nav>
      </div>
      {adding && (
        <div className="modal-backdrop">
          <section
            className="account-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-account-title"
          >
            <div className="dialog-head">
              <h2 id="new-account-title">
                {recovering ? "Retry account save" : "Add account"}
              </h2>
              <button
                aria-label="Close"
                disabled={busy}
                onClick={() => setAdding(false)}
              >
                ×
              </button>
            </div>
            <form onSubmit={save}>
              <label htmlFor="account-name">Account name</label>
              <input
                id="account-name"
                name="name"
                maxLength={80}
                required
                autoFocus
                disabled={busy}
              />
              <label htmlFor="institution">Bank or provider</label>
              <input
                id="institution"
                name="provider"
                maxLength={80}
                placeholder="For example, Very or JD Williams"
                disabled={busy}
              />
              <label htmlFor="kind">Account type</label>
              <select
                id="kind"
                name="kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as AccountKind)}
                disabled={busy}
              >
                {accountKinds.map((k) => (
                  <option key={k} value={k}>
                    {kindLabels[k]}
                  </option>
                ))}
              </select>
              <label htmlFor="balance">
                {isDebt(kind) ? "Balance owed (£)" : "Current balance (£)"}
              </label>
              <input
                id="balance"
                name="balance"
                inputMode="decimal"
                pattern={
                  kind === "current"
                    ? "-?(0|[1-9][0-9]{0,7})([.][0-9]{1,2})?"
                    : "(0|[1-9][0-9]{0,7})([.][0-9]{1,2})?"
                }
                placeholder="0.00"
                required
                maxLength={12}
                disabled={busy}
              />
              <p className="offline-info">
                {isDebt(kind)
                  ? "Enter the positive amount owed. It will display as a negative balance."
                  : "GBP only for this first slice. Current accounts may show an overdraft."}
              </p>
              {recovering && (
                <p className="offline-info">
                  Use the same details as the unconfirmed save. Its original key
                  has been retained; a different request will be rejected if
                  that save already committed.
                </p>
              )}
              {error && (
                <p role="alert" className="error-text">
                  {error}
                </p>
              )}
              <div className="dialog-actions">
                <button
                  type="button"
                  className="quiet"
                  disabled={busy}
                  onClick={() => setAdding(false)}
                >
                  Cancel
                </button>
                <button className="source-action" disabled={busy || checking}>
                  {busy
                    ? "Saving…"
                    : recovering
                      ? "Retry original save"
                      : "Save account"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
