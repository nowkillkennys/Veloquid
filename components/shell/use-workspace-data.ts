"use client";
import { useCallback, useEffect, useState } from "react";
import type { HomeData } from "@/lib/home/types";

export interface MonzoStatus { connections: { id: string; phase: string; accountIds: string[]; sync?: { enabled: boolean; lastSuccessAt: string | null; error: string | null } }[] }
export type WorkspaceData = HomeData & { monzo: MonzoStatus | null };

async function get(path: string, userId: string) {
  const r = await fetch(path, { cache: "no-store", headers: { "X-Veloquid-Owner": userId } });
  if (r.status === 401) { location.replace("/login"); return new Promise(() => {}); }
  if (!r.ok) throw new Error("Couldn't load your money summary. Try again.");
  return r.json();
}
// Monzo status is optional (503 when disabled); any failure just means "no Monzo info".
async function monzoStatus(userId: string): Promise<MonzoStatus | null> {
  const r = await fetch("/api/monzo/status", { cache: "no-store", headers: { "X-Veloquid-Owner": userId } });
  if (!r.ok) return null;
  const j = await r.json();
  return Array.isArray(j?.connections) ? { connections: j.connections } : null;
}

export function useWorkspaceData(userId: string) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [data, setData] = useState<WorkspaceData>();
  const [error, setError] = useState<string>();
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    const refetch = () => { if (document.visibilityState === "visible") reload(); };
    const timer = setInterval(refetch, 60_000);
    document.addEventListener("visibilitychange", refetch);
    addEventListener("focus", refetch);
    addEventListener("veloquid:data-changed", reload);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refetch);
      removeEventListener("focus", refetch);
      removeEventListener("veloquid:data-changed", reload);
    };
  }, [reload]);
  useEffect(() => {
    let alive = true;
    setState((s) => (s === "ready" ? s : "loading"));
    Promise.all([get("/api/ledger", userId), get("/api/planner", userId), get("/api/preferences", userId), Promise.allSettled([monzoStatus(userId)])])
      .then(([ledger, planner, prefs, [monzo]]) => {
        if (!alive) return;
        setData({
          transactions: ledger.transactions ?? [],
          customTags: ledger.tagSet?.tags ?? [],
          accounts: ledger.accounts ?? [],
          events: planner.events ?? [],
          dashboardTagIds: prefs.data?.dashboardTagIds ?? [],
          monzo: monzo.status === "fulfilled" ? monzo.value : null,
          fetchedAt: Date.now(),
        });
        setState("ready");
      })
      .catch((e) => { if (alive) { setError(e instanceof Error ? e.message : String(e)); setState("error"); } });
    return () => { alive = false; };
  }, [userId, tick]);
  return { state, data, error, reload };
}
