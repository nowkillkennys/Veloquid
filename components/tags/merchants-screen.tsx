"use client";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { presetSpendingSearch } from "@/components/spending/spending-screen";
import { formatMinor } from "@/lib/home/money";
import { merchantGroups } from "@/lib/tags/model";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const signed = (m: bigint) => (m > 0n ? `+${formatMinor(m)}` : formatMinor(m));
const SHOWN = 200;

export function MerchantsScreen({ data, state, error, stale = false, reload, onNavigate }: { data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => (data ? merchantGroups(data.transactions, query) : []), [data, query]);
  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data) return <div role="status" aria-label="Loading merchants" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;
  const shown = groups.slice(0, SHOWN);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      <button type="button" onClick={() => onNavigate("#transactions")} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />Spending</button>
      <h1 className="text-lg font-semibold">Merchants</h1>
      {stale && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}
      <label className="text-xs text-muted-foreground" htmlFor="mc-search">Search merchants
        <input id="mc-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search merchants" className={`mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm ${focus}`} /></label>
      <p role="status" className="text-xs text-muted-foreground">{groups.length} {groups.length === 1 ? "merchant" : "merchants"} across your saved transactions.</p>
      {groups.length === 0 ? <Card className="text-center"><p className="text-sm">No matching merchants.</p></Card> : (
        <Card className="p-2"><ul className="m-0 flex list-none flex-col p-0">{shown.map((g) => (
          <li key={g.name}><button type="button" aria-label={`${g.name}, ${g.count} ${g.count === 1 ? "transaction" : "transactions"}. View in Spending`} onClick={() => { presetSpendingSearch(g.name); onNavigate("#transactions"); }}
            className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2 py-1 text-left cursor-pointer hover:bg-muted ${focus}`}>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{g.name}</span><span className="block text-xs text-muted-foreground">{g.count} {g.count === 1 ? "transaction" : "transactions"}</span></span>
            <span className="tabular text-sm font-semibold">{signed(g.totalMinor)}</span><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /></button></li>))}</ul></Card>
      )}
      {groups.length > SHOWN && <p className="text-xs text-muted-foreground">Showing the first {SHOWN} of {groups.length}. Search to narrow the list.</p>}
    </div>
  );
}
