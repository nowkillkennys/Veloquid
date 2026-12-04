"use client";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { presetSpendingCategory, presetSpendingSearch } from "@/components/spending/spending-screen";
import { saveReportGrouping } from "@/lib/client/tag-rules";
import { formatMinor } from "@/lib/home/money";
import { tagMap } from "@/lib/home/spending";
import { monthLabel, shiftMonth } from "@/lib/spending/list";
import { buildReport, GROUPINGS, isGrouping, SPAN, type Grouping } from "@/lib/spending/report";
import type { WorkspaceData } from "@/components/shell/use-workspace-data";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indicator";
const fieldCls = `min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm ${focus}`;
const TABS = [["inout", "In vs Out"], ["categories", "Categories"], ["merchants", "Merchant spend"], ["frequency", "Merchant frequency"]] as const;
type Tab = (typeof TABS)[number][0];
const today = () => new Date().toLocaleDateString("en-CA");
const percent = (permille: number) => `${(permille / 10).toFixed(1)}%`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Decorative proportional bar; the figures beside it carry the meaning. */
function Fill({ permille, colour }: { permille: number; colour: string }) {
  return <span aria-hidden className="block h-2 w-full overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full" style={{ width: `${Math.max(permille > 0 ? 1 : 0, Math.min(100, permille / 10))}%`, background: colour }} /></span>;
}

export function ReportScreen({ data, state, error, stale = false, userId, reload, onNavigate }: { userId: string; data?: WorkspaceData; stale?: boolean; state: "loading" | "ready" | "error"; error?: string; reload: () => void; onNavigate: (hash: string) => void }) {
  const current = today().slice(0, 7);
  const [month, setMonth] = useState(current);
  const [tab, setTab] = useState<Tab>("inout");
  const [picked, setPicked] = useState<Grouping | null>(null);
  const [note, setNote] = useState("");
  const grouping: Grouping = picked ?? (isGrouping(data?.reportGrouping) ? data.reportGrouping : "Monthly");
  const span = SPAN[grouping];
  const report = useMemo(() => (data ? buildReport({ transactions: data.transactions, tags: tagMap(data.customTags), month, span }) : null), [data, month, span]);

  if (state === "error") return (
    <div className="p-6 text-center"><p role="alert" className="mb-3 text-sm">{error}</p>
      <button onClick={reload} className={`min-h-[44px] rounded-xl border border-border px-4 py-2 text-sm cursor-pointer ${focus}`}>Try again</button></div>
  );
  if (!data || !report) return <div role="status" aria-label="Loading your spend report" aria-busy="true" className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-3xl bg-muted motion-reduce:animate-none" />)}</div>;

  const range = report.startMonth === report.endMonth ? monthLabel(month) : `${monthLabel(report.startMonth)} to ${monthLabel(report.endMonth)}`;
  const peak = report.inMinor > report.outMinor ? report.inMinor : report.outMinor;
  const share = (v: bigint) => (peak > 0n ? Number((v * 1000n) / peak) : 0);
  const topSpend = report.merchants[0]?.minor ?? 0n;
  const topCount = report.frequency[0]?.count ?? 0;
  const changePeriod = async (g: Grouping) => {
    setPicked(g); setNote("");
    const res = await saveReportGrouping(userId, g);
    if (res.ok || res.status === 409) reload();
    if (!res.ok) setNote(`${res.message}. Showing it for now only.`);
  };
  const openCategory = (name: string) => { presetSpendingCategory(name, span === 1 ? month : undefined); onNavigate("#transactions"); };
  const openMerchant = (name: string) => { presetSpendingSearch(name, span === 1 ? month : undefined); onNavigate("#transactions"); };
  const move = (n: number) => setMonth(shiftMonth(month, n));
  const rowBtn = `flex min-h-[44px] w-full flex-col gap-1 rounded-xl px-1 py-1.5 text-left cursor-pointer hover:bg-muted ${focus}`;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
      <button type="button" onClick={() => onNavigate("#transactions")} className={`inline-flex min-h-[44px] items-center gap-1 self-start rounded-xl px-1 text-sm font-semibold text-primary cursor-pointer ${focus}`}><ChevronLeft className="h-4 w-4" aria-hidden />Spending</button>
      <h1 className="text-lg font-semibold">Spend report</h1>
      {stale && <p role="status" className="text-xs text-muted-foreground">Couldn&rsquo;t refresh — showing your last update</p>}
      {note && <p role="alert" className="text-sm">{note}</p>}

      <div className="flex items-center justify-between">
        <button type="button" aria-label="Previous month" onClick={() => move(-1)} className={`inline-flex h-11 w-11 items-center justify-center rounded-xl cursor-pointer hover:bg-muted ${focus}`}><ChevronLeft className="h-5 w-5" aria-hidden /></button>
        <p aria-live="polite" className="text-sm font-semibold">{range}</p>
        <button type="button" aria-label="Next month" disabled={month >= current} onClick={() => move(1)} className={`inline-flex h-11 w-11 items-center justify-center rounded-xl cursor-pointer hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 ${focus}`}><ChevronRight className="h-5 w-5" aria-hidden /></button>
      </div>
      <Card>
        <label className="text-xs text-muted-foreground">Period
          <select value={grouping} onChange={(e) => { if (isGrouping(e.target.value)) void changePeriod(e.target.value); }} className={`mt-1 ${fieldCls}`}>{GROUPINGS.map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
        <p className="mt-1 text-xs text-muted-foreground">Ends at the month shown. These are period totals, not averages.</p>
      </Card>

      <div role="group" aria-label="Report view" className="flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={`min-h-[44px] rounded-xl border border-border px-4 text-sm cursor-pointer ${focus} ${tab === k ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{label}</button>
        ))}
      </div>

      {report.rowCount === 0 ? (
        <Card className="text-center"><p role="status" className="text-sm">No saved transactions in {range}.</p></Card>
      ) : tab === "inout" ? (
        <Card>
          <CardTitle>In vs Out, {range}</CardTitle>
          <ul className="m-0 mt-2 list-none space-y-3 p-0">
            <li><div className="flex items-baseline justify-between text-sm"><span>In</span><strong className="tabular">{formatMinor(report.inMinor)}</strong></div><Fill permille={share(report.inMinor)} colour="var(--primary)" /></li>
            <li><div className="flex items-baseline justify-between text-sm"><span>Out</span><strong className="tabular">{formatMinor(report.outMinor)}</strong></div><Fill permille={share(report.outMinor)} colour="var(--foreground)" /></li>
          </ul>
          <p className="mt-3 flex items-baseline justify-between text-sm"><span>Difference</span><strong className="tabular">{report.netMinor > 0n ? "+" : ""}{formatMinor(report.netMinor)}</strong></p>
          {report.refundsMinor > 0n && <p className="mt-1 text-xs text-muted-foreground">Out is after {formatMinor(report.refundsMinor)} of refunds into spending categories.</p>}
        </Card>
      ) : tab === "categories" ? (
        <Card>
          <CardTitle>Spending by category, {range}</CardTitle>
          {report.categories.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No spending in this period.</p> : (
            <ul className="m-0 mt-2 list-none p-0">
              {report.categories.map((c) => (
                <li key={c.name}>
                  <button type="button" onClick={() => openCategory(c.name)} className={rowBtn}>
                    <span className="flex w-full items-center gap-2 text-sm"><i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} /><span className="flex-1 truncate">{c.name}<span className="sr-only">, {plural(c.count, "transaction", "transactions")}, view in Spending</span></span><span className="tabular text-xs text-muted-foreground">{percent(c.permille)}</span><strong className="tabular">{formatMinor(c.minor)}</strong></span>
                    <Fill permille={c.permille} colour={c.color} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : (
        <Card>
          <CardTitle>{tab === "merchants" ? "Top merchants by spend" : "Most visited merchants"}, {range}</CardTitle>
          {(tab === "merchants" ? report.merchants : report.frequency).length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No merchants in this period.</p> : (
            <ol className="m-0 mt-2 list-none p-0">
              {(tab === "merchants" ? report.merchants : report.frequency).map((m, i) => (
                <li key={m.name}>
                  <button type="button" onClick={() => openMerchant(m.name)} className={rowBtn}>
                    <span className="flex w-full items-center gap-2 text-sm"><span className="tabular w-5 text-xs text-muted-foreground">{i + 1}</span><span className="min-w-0 flex-1"><span className="block truncate">{m.name}</span><span className="block text-xs text-muted-foreground">{plural(m.count, "transaction", "transactions")}</span></span><strong className="tabular">{tab === "merchants" ? formatMinor(m.minor) : plural(m.count, "visit", "visits")}</strong></span>
                    <Fill permille={tab === "merchants" ? (topSpend > 0n ? Number((m.minor * 1000n) / topSpend) : 0) : topCount > 0 ? Math.round((m.count * 1000) / topCount) : 0} colour="var(--primary)" />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Card>
      )}
      <p className="text-xs text-muted-foreground">{plural(report.rowCount, "saved record", "saved records")} in {range}. Transfers and entries marked &lsquo;not in reports&rsquo; are left out.</p>
    </div>
  );
}
