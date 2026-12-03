"use client";
import { useCallback, useEffect, useState } from "react";
import type { HomeAccount, LedgerTx, PlannerEvent, TagLike } from "@/lib/home/types";
export interface HomeData { transactions: LedgerTx[]; customTags: TagLike[]; accounts: HomeAccount[]; events: PlannerEvent[]; dashboardTagIds: string[]; fetchedAt: number }
async function get(path: string, userId: string) {
  const r = await fetch(path, { cache: "no-store", headers: { "X-Veloquid-Owner": userId } });
  if (r.status === 401) { location.replace("/login"); return new Promise(() => {}); }
  if (!r.ok) throw new Error("Couldn't load your money summary. Try again.");
  return r.json();
}
export function useHomeData(userId: string, active: boolean) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [data, setData] = useState<HomeData>();
  const [error, setError] = useState<string>();
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    if (!active) return;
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
  }, [active, reload]);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    setState((s) => (s === "ready" ? s : "loading"));
    Promise.all([get("/api/ledger", userId), get("/api/planner", userId), get("/api/preferences", userId)])
      .then(([ledger, planner, prefs]) => {
        if (!alive) return;
        setData({
          transactions: ledger.transactions ?? [],
          customTags: ledger.tagSet?.tags ?? [],
          accounts: ledger.accounts ?? [],
          events: planner.events ?? [],
          dashboardTagIds: prefs.data?.dashboardTagIds ?? [],
          fetchedAt: Date.now(),
        });
        setState("ready");
      })
      .catch((e) => { if (alive) { setError(e instanceof Error ? e.message : String(e)); setState("error"); } });
    return () => { alive = false; };
  }, [userId, active, tick]);
  return { state, data, error, reload };
}
