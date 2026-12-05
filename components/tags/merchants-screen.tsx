"use client";
import { useMemo, useState } from "react";
import { presetSpendingSearch } from "@/components/spending/spending-screen";
import { merchantGroups } from "@/lib/tags/model";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";
import { field, focus, hint, lbl } from "@/components/settings/frame";
import { BackLink, Failed, Loading, h1Cls, pageCls } from "@/components/tidy/section";
import { TxRow } from "@/components/tidy/tx-row";

const SHOWN = 200;

export function MerchantsScreen({ data, state, error, stale = false, reload, onNavigate }: { data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => (data ? merchantGroups(data.transactions, query) : []), [data, query]);
  if (state === "error") return <Failed message={error} retry={reload} />;
  if (!data) return <Loading label="Loading merchants" />;
  const shown = groups.slice(0, SHOWN);
  return (
    <div className={pageCls}>
      <BackLink label="Spending" onClick={() => onNavigate("#transactions")} />
      <h1 className={`${h1Cls} mb-6`}>Merchants</h1>
      {stale && <p role="status" className={`${hint} mb-3`}>Couldn&rsquo;t refresh, showing your last update</p>}
      <div className="mb-2"><label className={lbl} htmlFor="mc-search">Search merchants</label>
        <input id="mc-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search merchants" className={field} /></div>
      <p role="status" className={`${hint} mb-6`}>{groups.length} {groups.length === 1 ? "merchant" : "merchants"} across your saved transactions.</p>
      {groups.length === 0 ? <p className="m-0 text-base">No matching merchants.</p> : (
        <ul className="m-0 flex list-none flex-col p-0">{shown.map((g) => (
          <li key={g.name}><TxRow name={g.name} detail={`${g.count} ${g.count === 1 ? "transaction" : "transactions"}`} amountMinor={g.totalMinor} className={focus}
            aria-label={`${g.name}, ${g.count} ${g.count === 1 ? "transaction" : "transactions"}. View in Spending`} onClick={() => { presetSpendingSearch(g.name); onNavigate("#transactions"); }} /></li>))}</ul>
      )}
      {groups.length > SHOWN && <p className={`${hint} mt-4`}>Showing the first {SHOWN} of {groups.length}. Search to narrow the list.</p>}
    </div>
  );
}
