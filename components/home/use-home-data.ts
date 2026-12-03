"use client";
import { useCallback, useEffect, useState } from "react";
import type { HomeAccount, LedgerTx, PlannerEvent, TagLike } from "@/lib/home/types";
export interface HomeData { transactions: LedgerTx[]; customTags: TagLike[]; accounts: HomeAccount[]; events: PlannerEvent[]; dashboardTagIds: string[] }
async function get(path: string, userId: string) {
  const r = await fetch(path, { cache: "no-store", headers: { "X-Veloquid-Owner": userId } });
  if (r.status === 401) { location.replace("/login"); throw new Error("Signed out"); }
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
        });
        setState("ready");
      })
      .catch((e) => { if (alive) { setError(e instanceof Error ? e.message : String(e)); setState("error"); } });
    return () => { alive = false; };
  }, [userId, active, tick]);
  return { state, data, error, reload };
}
