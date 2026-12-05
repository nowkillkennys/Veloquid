"use client";
import { DebtPlanner } from "@/components/bills/debt-planner";
import { MoneyInsights } from "@/components/bills/money-insights";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { BackLink, Failed, h1Cls, Loading, pageCls } from "@/components/tidy/section";

export function InsightsScreen({ userId, data, state, error, stale = false, reload, onNavigate }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data) return <Loading label="Loading insights" />;
  return (
    <div className={pageCls}>
      <BackLink label="Bills" onClick={() => onNavigate("#planner")} />
      <h1 className={h1Cls}>Insights &amp; debt planner</h1>
      {stale && <p role="status" className="m-0 mt-2 text-sm text-muted-foreground">Couldn&rsquo;t refresh, showing your last update</p>}
      <DebtPlanner accounts={data.accounts} onNavigate={onNavigate} />
      <MoneyInsights userId={userId} />
    </div>
  );
}
