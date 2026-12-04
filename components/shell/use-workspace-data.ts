"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { HomeData } from "@/lib/home/types";
import type { BudgetSet } from "@/lib/budgets/model";
import { isSignInChanged } from "@/lib/client/request";

export interface MonzoStatus { ready?: boolean; connections: { id: string; phase: string; accountIds: string[]; sync?: { enabled: boolean; lastSuccessAt: string | null; error: string | null } }[] }
export type WorkspaceData = HomeData & { monzo: MonzoStatus | null; ledgerVersion: number; budgets: BudgetSet | null; institutions: { id: string; name: string; kind: string }[]; reportGrouping: string; planner: { version: number; selectedAccounts: string[] } | null };

// Background refreshes send X-Veloquid-Background; every polled GET route (ledger, planner, preferences, budgets,
// monzo/status, accounts, tags, ai/status) then authenticates without touching last_seen_at, so polling never extends the session.
export function headersFor(userId: string, background: boolean): Record<string, string> {
  return background ? { "X-Veloquid-Owner": userId, "X-Veloquid-Background": "true" } : { "X-Veloquid-Owner": userId };
}
// 401, or 409 "Sign-in changed" (the cookie's user is no longer the page's owner), ends this page's session view.
async function signedOut(r: Response) { return isSignInChanged(r.status, r.status === 409 ? await r.clone().json().catch(() => null) : null); }
async function get(path: string, userId: string, background: boolean) {
  const r = await fetch(path, { cache: "no-store", headers: headersFor(userId, background) });
  if (await signedOut(r)) { location.replace("/login"); return new Promise(() => {}); }
  if (!r.ok) throw new Error("Couldn't load your money summary. Try again.");
  return r.json();
}
// Monzo status is optional (503 when disabled); any failure just means "no Monzo info".
async function monzoStatus(userId: string, background: boolean): Promise<MonzoStatus | null> {
  const r = await fetch("/api/monzo/status", { cache: "no-store", headers: headersFor(userId, background) });
  if (!r.ok) return null;
  const j = await r.json();
  return Array.isArray(j?.connections) ? { connections: j.connections, ready: typeof j.ready === "boolean" ? j.ready : undefined } : null;
}

// Budgets are optional for the other screens: a failed fetch just means "no budgets info".
async function budgetSet(userId: string, background: boolean): Promise<BudgetSet | null> {
  const r = await fetch("/api/budgets", { cache: "no-store", headers: headersFor(userId, background) });
  if (await signedOut(r)) { location.replace("/login"); return new Promise(() => {}); }
  if (!r.ok) return null;
  const j = await r.json();
  return Array.isArray(j?.budgets) && Number.isSafeInteger(j.version) ? { version: j.version, budgets: j.budgets, duration: j.duration, start: j.start } : null;
}

export function useWorkspaceData(userId: string) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [data, setData] = useState<WorkspaceData>();
  const dataRef = useRef<WorkspaceData | undefined>(undefined);
  useEffect(() => { dataRef.current = data; }, [data]);
  const [error, setError] = useState<string>();
  const [refreshError, setRefreshError] = useState<string>();
  const [tick, setTick] = useState(0);
  const nextBackground = useRef(false);
  const reload = useCallback(() => { nextBackground.current = false; setTick((n) => n + 1); }, []); // explicit user reload: counts as activity
  const refresh = useCallback(() => { nextBackground.current = true; setTick((n) => n + 1); }, []);
  useEffect(() => {
    let last = 0;
    // focus and visibilitychange often fire together; coalesce refreshes started within 5 s of each other.
    const refetch = () => { if (document.visibilityState !== "visible" || Date.now() - last < 5_000) return; last = Date.now(); refresh(); };
    const timer = setInterval(refetch, 60_000);
    document.addEventListener("visibilitychange", refetch);
    addEventListener("focus", refetch);
    addEventListener("veloquid:data-changed", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refetch);
      removeEventListener("focus", refetch);
      removeEventListener("veloquid:data-changed", refresh);
    };
  }, [refresh]);
  useEffect(() => {
    let alive = true;
    const background = nextBackground.current;
    nextBackground.current = false;
    setState((s) => (s === "ready" ? s : "loading"));
    Promise.all([get("/api/ledger", userId, background), get("/api/planner", userId, background), get("/api/preferences", userId, background), Promise.allSettled([monzoStatus(userId, background)]), Promise.allSettled([budgetSet(userId, background)])])
      .then(([ledger, planner, prefs, [monzo], [budgets]]) => {
        if (!alive) return;
        setData({
          transactions: ledger.transactions ?? [],
          customTags: ledger.tagSet?.tags ?? [],
          accounts: ledger.accounts ?? [],
          events: planner.events ?? [],
          payday: prefs.data?.payday?.mode === "manual" ? prefs.data.payday : null,
          planner: Number.isSafeInteger(planner.version) && Array.isArray(planner.selectedAccounts) ? { version: planner.version, selectedAccounts: planner.selectedAccounts } : null,
          dashboardTagIds: prefs.data?.dashboardTagIds ?? [],
          institutions: Array.isArray(prefs.data?.institutions) ? prefs.data.institutions : [],
          reportGrouping: typeof prefs.data?.reportGrouping === "string" ? prefs.data.reportGrouping : "Monthly",
          ledgerVersion: Number.isSafeInteger(ledger.version) ? ledger.version : 0,
          budgets: budgets.status === "fulfilled" ? budgets.value : null,
          monzo: monzo.status === "fulfilled" ? monzo.value : null,
          fetchedAt: Date.now(),
        });
        setError(undefined); setRefreshError(undefined);
        setState("ready");
      })
      .catch((e) => {
        if (!alive) return;
        const msg = e instanceof Error ? e.message : String(e);
        // Keep good data on screen when a refresh fails; only a failed first load is an error screen.
        if (dataRef.current) setRefreshError(msg); else { setError(msg); setState("error"); }
      });
    return () => { alive = false; };
  }, [userId, tick]);
  return { state, data, error, reload, stale: refreshError !== undefined, refreshError };
}
