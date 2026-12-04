"use client";
import { ChevronLeft } from "lucide-react";
import { DebtPlanner } from "@/components/bills/debt-planner";
import { MoneyInsights } from "@/components/bills/money-insights";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { focus } from "./insights-ui";

export function InsightsScreen({ userId, data, state, error, stale = false, reload, onNavigate }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data) return <div role="status" aria-label="Loading insights" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      <button type="button" onClick={() => onNavigate("#planner")} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />Bills</button>
      <h1 className="text-lg font-semibold">Insights &amp; debt planner</h1>
      {stale && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}
      <DebtPlanner accounts={data.accounts} onNavigate={onNavigate} />
      <MoneyInsights userId={userId} />
    </div>
  );
}
